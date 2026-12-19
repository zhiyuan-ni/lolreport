package desktop

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/csv"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"sort"
	"strings"
	"time"
)

type dataSource struct {
	ID, At, Profile, Region string
	Bytes                   int64
	Matches                 int
}

type dataInventory struct {
	Profile, First, Last           string
	Database, Details, Reclaimable int64
	Matches, Files, Duplicates     int
	Backups, Exports               []dataSource
}

var backupName = regexp.MustCompile(`^LOLReport-(EUW1|EUN1)-([0-9A-F]{12})-([0-9]{8}-[0-9]{6})-[0-9a-f]{12}\.zip$`)

func sourceID(name string) string {
	sum := sha256.Sum256([]byte("source/" + name))
	return fmt.Sprintf("%x", sum[:12])
}

// Keep discovery separate from validation. A listed file still needs to pass
// every identity and content check before a preview can be issued.
func dataSources(root, kind string, p centerProfile) ([]dataSource, error) {
	out := []dataSource{}
	dir, err := dataDirectory(root, kind, false)
	if errors.Is(err, os.ErrNotExist) {
		return out, nil
	}
	if err != nil {
		return nil, err
	}
	entries, err := os.ReadDir(dir)
	if err != nil {
		return nil, err
	}
	for _, e := range entries {
		name := e.Name()
		item := dataSource{ID: sourceID(name)}
		if kind == "backups" {
			m := backupName.FindStringSubmatch(name)
			if m == nil || !e.Type().IsRegular() || p.ID != "" && p.ID != m[2] {
				continue
			}
			at, err := time.Parse("20060102-150405", m[3])
			if err != nil {
				continue
			}
			st, err := e.Info()
			if err != nil || !st.Mode().IsRegular() {
				continue
			}
			item.Region, item.Profile, item.At, item.Bytes = m[1], m[2], at.Format(time.RFC3339), st.Size()
		} else {
			if !e.IsDir() || !autoFolder.MatchString(name) || !strings.HasSuffix(name, "-"+p.Region) {
				continue
			}
			at, err := time.ParseInLocation("20060102-150405.000", strings.TrimSuffix(name, "-"+p.Region), time.Local)
			if err != nil {
				continue
			}
			path := filepath.Join(dir, name)
			summaryFile, err := regularData(filepath.Join(path, "summary.json"), 2<<20)
			if err != nil {
				continue
			}
			var info summary
			if json.Unmarshal(summaryFile, &info) != nil || info.Region != p.Region || info.Modes["custom"] < 0 {
				continue
			}
			matches := info.Matches - info.Modes["custom"]
			if info.Matches == 0 && info.Modes == nil {
				matches = info.Mayhem
			}
			if matches <= 0 || !hasPersonalStats(filepath.Join(path, "players.csv")) {
				continue
			}
			item.Region, item.At, item.Matches = info.Region, at.UTC().Format("2006-01-02T15:04:05.000Z"), matches
		}
		out = append(out, item)
	}
	sort.SliceStable(out, func(i, j int) bool { return out[i].At > out[j].At })
	return out, nil
}

func hasPersonalStats(path string) bool {
	st, err := os.Lstat(path)
	if err != nil || !st.Mode().IsRegular() || st.Size() > maxTransfer {
		return false
	}
	f, err := os.Open(path)
	if err != nil {
		return false
	}
	defer f.Close()
	fields, err := csv.NewReader(io.LimitReader(f, 8192)).Read()
	return err == nil && slices.Contains(fields, "kills") && slices.Contains(fields, "role")
}

func regularData(path string, limit int64) ([]byte, error) {
	st, err := os.Lstat(path)
	if err != nil {
		return nil, err
	}
	if !st.Mode().IsRegular() || st.Size() > limit {
		return nil, errRow
	}
	f, err := os.Open(path)
	if err != nil {
		return nil, err
	}
	defer f.Close()
	raw, err := io.ReadAll(io.LimitReader(f, limit+1))
	if err != nil || int64(len(raw)) != st.Size() {
		return nil, errRow
	}
	return raw, nil
}

type inputFiles map[string][]byte

func (files inputFiles) open(name string) (io.ReadCloser, error) {
	raw, ok := files[name]
	if !ok {
		return nil, os.ErrNotExist
	}
	return io.NopCloser(bytes.NewReader(raw)), nil
}

// Only opaque identifiers from the fixed local folders can be resolved.
func localInput(root, action, id string, p centerProfile) (inputFiles, error) {
	kind := "reports"
	if action == "restore" {
		kind = "backups"
	}
	dir, err := dataDirectory(root, kind, false)
	if err != nil {
		return nil, err
	}
	entries, err := os.ReadDir(dir)
	if err != nil {
		return nil, err
	}
	for _, entry := range entries {
		name := entry.Name()
		if sourceID(name) != id {
			continue
		}
		if action == "restore" && backupName.MatchString(name) {
			raw, err := regularData(filepath.Join(dir, name), maxTransfer)
			return inputFiles{"backup.zip": raw}, err
		}
		if action == "import" && entry.IsDir() && autoFolder.MatchString(name) && strings.HasSuffix(name, "-"+p.Region) {
			folder, err := dataDirectory(dir, name, false)
			if err != nil {
				return nil, err
			}
			files := inputFiles{}
			left := int64(maxTransfer)
			for _, file := range []string{"summary.json", "players.csv", "challenges.csv"} {
				raw, err := regularData(filepath.Join(folder, file), left)
				if file == "challenges.csv" && errors.Is(err, os.ErrNotExist) {
					continue
				}
				if err != nil {
					return nil, err
				}
				files[file] = raw
				left -= int64(len(raw))
			}
			return files, nil
		}
	}
	return nil, errProfile
}

type duplicate struct {
	ID, Size int64
	Sum      [32]byte
}

// A matching ID alone is insufficient. Leave unarchived, malformed, richer
// or differently encoded copies in place. Ignore rival indexes and assets.
func inspectDetails(ctx context.Context, dir string, set historySet, inv *dataInventory) ([]duplicate, error) {
	var out []duplicate
	ids, err := cachedIDs(dir)
	if err != nil {
		return nil, err
	}
	for _, id := range ids {
		if err := ctx.Err(); err != nil {
			return nil, err
		}
		path := filepath.Join(dir, slot(id)+".json")
		st, err := os.Lstat(path)
		if err != nil || !st.Mode().IsRegular() {
			continue
		}
		inv.Files++
		inv.Details += st.Size()
		g, ok := set.games[id]
		if !ok {
			continue
		}
		want, err := json.Marshal(g)
		// Older details can be an exact prefix of the evidence in SQLite.
		// Check the full record without the later SUMMARY as a second shape.
		if g.SummaryData != nil && int64(len(want)) > st.Size() {
			g.SummaryData = nil
			want, err = json.Marshal(g)
		}
		if err != nil || int64(len(want)) != st.Size() {
			continue
		}
		raw, err := regularData(path, st.Size())
		if err != nil || !bytes.Equal(want, raw) {
			continue
		}
		inv.Duplicates++
		inv.Reclaimable += st.Size()
		out = append(out, duplicate{id, st.Size(), sha256.Sum256(raw)})
	}
	return out, nil
}

func (h *reportCenter) inventory(ctx context.Context, p centerProfile) string {
	inv := &dataInventory{Profile: p.ID}
	var err error
	if inv.Backups, err = dataSources(h.root, "backups", p); err != nil {
		return "storage"
	}
	if p.ID != "" {
		if inv.Exports, err = dataSources(h.root, "reports", p); err != nil {
			return "storage"
		}
		dir, err := selectProfile(h.root, p.key)
		if err == nil {
			path := filepath.Join(dir, historyFile)
			if st, e := os.Lstat(path); e == nil {
				db, e := openHistory(ctx, dir, p.Region, nil)
				if e != nil {
					return "archive"
				}
				defer db.Close()
				set, e := db.read(ctx, 0)
				if e != nil {
					return "archive"
				}
				inv.Database = st.Size()
				games := set.ordered()
				inv.Matches = len(games)
				if len(games) > 0 {
					date := func(g game) string { return time.UnixMilli(g.Start).In(berlin).Format(time.DateOnly) }
					inv.First, inv.Last = date(games[len(games)-1]), date(games[0])
				}
				if _, e = inspectDetails(ctx, dir, set, inv); e != nil {
					return "storage"
				}
			} else if !errors.Is(e, os.ErrNotExist) {
				return "archive"
			}
		}
	}
	h.mu.Lock()
	h.state.Library = inv
	h.mu.Unlock()
	return ""
}
