package desktop

import (
	"aramreport/probe/annual"
	"archive/zip"
	"bytes"
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"sort"
	"time"
)

const (
	backupVersion = 1
	maxTransfer   = 128 << 20
	maxHistory    = 256 << 20
)

var errBackup = errors.New("invalid history backup")

// Portable data only. Never copy a database, execute SQL from a backup or
// extract an archive member to a path chosen by the input.
type backupData struct {
	Version         int
	Profile, Region string
	Automatic       bool
	Games           []game
	Excluded        []int64
	Social          *annual.SocialSnapshot `json:",omitempty"`
}

func randomCode(n int) string {
	b := make([]byte, n)
	rand.Read(b)
	return hex.EncodeToString(b)
}

func dataDirectory(root, name string, create bool) (string, error) {
	path := filepath.Join(root, name)
	if create {
		if err := os.Mkdir(path, 0700); err != nil && !errors.Is(err, os.ErrExist) {
			return "", err
		}
	}
	st, err := os.Lstat(path)
	if err != nil {
		return "", err
	}
	if !st.IsDir() || st.Mode()&os.ModeSymlink != 0 {
		return "", errProfile
	}
	return path, nil
}

func encodeBackup(dst io.Writer, data backupData) error {
	z := zip.NewWriter(dst)
	f, err := z.Create("history.json")
	if err != nil {
		return err
	}
	digest := sha256.New()
	bound := &boundedWriter{w: io.MultiWriter(f, digest), left: maxHistory}
	if err = json.NewEncoder(bound).Encode(data); err != nil {
		return err
	}
	f, err = z.Create("SHA256.txt")
	if err != nil {
		return err
	}
	if _, err = fmt.Fprintf(f, "%x", digest.Sum(nil)); err != nil {
		return err
	}
	return z.Close()
}

type boundedWriter struct {
	w    io.Writer
	left int
}

func (w *boundedWriter) Write(b []byte) (int, error) {
	if len(b) > w.left {
		return 0, errBackup
	}
	w.left -= len(b)
	return w.w.Write(b)
}

func saveBackup(ctx context.Context, root string, p centerProfile, db *historyDB, set historySet) (int64, error) {
	data := backupData{Version: backupVersion, Profile: p.key, Region: p.Region, Games: set.ordered()}
	if len(data.Games) == 0 {
		return 0, errBackup
	}
	for id := range set.excluded {
		data.Excluded = append(data.Excluded, id)
	}
	sort.Slice(data.Excluded, func(i, j int) bool { return data.Excluded[i] < data.Excluded[j] })
	if err := db.QueryRowContext(ctx, "SELECT automatic FROM profile WHERE singleton=1").Scan(&data.Automatic); err != nil {
		return 0, err
	}
	data.Social = db.socialSnapshot(ctx, root, data.Games)
	dir, err := dataDirectory(root, "backups", true)
	if err != nil {
		return 0, err
	}
	name := fmt.Sprintf("LOLReport-%s-%s-%s-%s.zip", p.Region, p.ID, time.Now().UTC().Format("20060102-150405"), randomCode(6))
	temp, err := os.CreateTemp(dir, ".backup-*")
	if err != nil {
		return 0, err
	}
	defer os.Remove(temp.Name())
	w := &boundedWriter{w: temp, left: maxTransfer}
	err = encodeBackup(w, data)
	if err == nil {
		err = temp.Sync()
	}
	if e := temp.Close(); err == nil {
		err = e
	}
	if err != nil {
		return 0, err
	}
	if err = ctx.Err(); err != nil {
		return 0, err
	}
	if err = publishFile(temp.Name(), filepath.Join(dir, name)); err != nil {
		return 0, err
	}
	return int64(maxTransfer - w.left), nil
}

func decodeBackup(ctx context.Context, b []byte) (backupData, historySet, error) {
	var data backupData
	set := historySet{games: map[int64]game{}, excluded: map[int64]bool{}}
	z, err := zip.NewReader(bytes.NewReader(b), int64(len(b)))
	if err != nil || len(b) > maxTransfer || len(z.File) != 2 {
		return data, set, errBackup
	}
	member := func(i int, name string, limit int64) ([]byte, error) {
		f := z.File[i]
		if f.Name != name || !f.Mode().IsRegular() || f.UncompressedSize64 > uint64(limit) {
			return nil, errBackup
		}
		stream, err := f.Open()
		if err != nil {
			return nil, err
		}
		defer stream.Close()
		raw, err := io.ReadAll(io.LimitReader(stream, limit+1))
		if err != nil || int64(len(raw)) > limit {
			return nil, errBackup
		}
		return raw, nil
	}
	sum, err := member(1, "SHA256.txt", 64)
	if err != nil || len(sum) != 64 {
		return data, set, errBackup
	}
	raw, err := member(0, "history.json", maxHistory)
	if err != nil || string(sum) != fmt.Sprintf("%x", sha256.Sum256(raw)) {
		return data, set, errBackup
	}
	decoder := json.NewDecoder(bytes.NewReader(raw))
	decoder.DisallowUnknownFields()
	if decoder.Decode(&data) != nil || decoder.Decode(new(any)) != io.EOF || data.Version != backupVersion ||
		!profileKey.MatchString(data.Profile) || (data.Region != "EUW1" && data.Region != "EUN1") || len(data.Games) == 0 {
		return data, set, errBackup
	}
	for _, id := range data.Excluded {
		if id <= 0 || set.excluded[id] {
			return data, set, errBackup
		}
		set.excluded[id] = true
	}
	for _, g := range data.Games {
		if err := ctx.Err(); err != nil {
			return data, set, err
		}
		if _, ok := set.games[g.ID]; ok || set.excluded[g.ID] || !historical(g) || g.Personal.Won > 1 || g.Personal.TopDamage > 1 {
			return data, set, errBackup
		}
		set.games[g.ID] = cleanHistory(g)
	}
	if s := data.Social; s != nil {
		for id, row := range s.Matches {
			if _, ok := set.games[id]; !ok || len(row.Allies)+len(row.Enemies) > 32 {
				return data, set, errBackup
			}
			for _, list := range [][]int{row.Allies, row.Enemies} {
				for _, ref := range list {
					if ref < 0 || ref >= len(s.Names) {
						return data, set, errBackup
					}
				}
			}
		}
		for id := range s.Guests {
			if _, ok := s.Matches[id]; !ok {
				return data, set, errBackup
			}
		}
	}
	data.Games = nil
	return data, set, nil
}
