package desktop

import (
	"aramreport/probe/annual"
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"strings"
)

// Never guess between profiles, including when a second profile has no
// database yet. An explicit selection must be a local profile directory.
func selectProfile(root, key string) (string, error) {
	cache := filepath.Join(root, "private-cache")
	if key == "" {
		entries, err := os.ReadDir(cache)
		if err != nil {
			return "", err
		}
		if len(entries) != 1 || !entries[0].IsDir() {
			return "", errors.New("select one private-cache folder with -profile")
		}
		key = entries[0].Name()
	}
	if !profileKey.MatchString(key) {
		return "", errProfile
	}
	dir := filepath.Join(cache, key)
	info, err := os.Lstat(dir)
	if err != nil || !info.IsDir() || info.Mode()&os.ModeSymlink != 0 {
		return "", errProfile
	}
	return dir, nil
}

// Online scans know the profile from the signed-in account. For an older
// offline installation require a verified export and matching cached games
// before assigning a platform to a new database.
func prepareHistory(ctx context.Context, dir, region string, proof *historySet) (*historyDB, error) {
	if _, err := os.Lstat(filepath.Join(dir, historyFile)); err == nil || !errors.Is(err, os.ErrNotExist) {
		return openHistory(ctx, dir, region, nil)
	}
	old, err := legacyHistory(ctx, dir)
	if err != nil {
		return nil, err
	}
	if proof != nil {
		if err = old.verify(*proof); err != nil {
			return nil, err
		}
	}
	return openHistory(ctx, dir, region, &old)
}

func (r *report) useHistory(ctx context.Context, root string, c *client) (*historyDB, error) {
	dir := cacheDir(root, c)
	if err := os.MkdirAll(dir, 0700); err != nil {
		return nil, err
	}
	h, err := prepareHistory(ctx, dir, c.platform, nil)
	if err != nil {
		return nil, err
	}
	set, err := h.read(ctx, 0)
	if err != nil {
		h.Close()
		return nil, err
	}
	r.library = &set
	return h, nil
}

func (r *report) canSyncHistory() bool {
	if r.Stop == "Processed the visible match list" {
		return true
	}
	if r.Stop == noListedMatches {
		for _, src := range r.from {
			if src.custom {
				return true
			}
		}
	}
	return false
}

func (r *report) syncHistory(ctx context.Context, h *historyDB) error {
	if h.region != r.Region {
		return errProfile
	}
	excluded := map[int64]bool{}
	for id, src := range r.from {
		if src.custom {
			excluded[id] = true
		}
	}
	var err error
	r.History, err = h.mergeBatch(ctx, r.games, excluded, r.Automatic)
	return err
}

// Only the folder name and digest are stored. No display names enter SQLite.
// If the source is missing or changed, the personal games still stand alone.
func (h *historyDB) remember(ctx context.Context, root, folder string) error {
	parent, err := filepath.Abs(filepath.Join(root, "reports"))
	if err != nil {
		return err
	}
	path, err := filepath.Abs(folder)
	if err != nil {
		return err
	}
	base := filepath.Base(path)
	if filepath.Dir(path) != parent || (!autoFolder.MatchString(base) && !previewFolder.MatchString(base)) || !strings.HasSuffix(base, "-"+h.region) {
		return nil
	}
	b, err := os.ReadFile(filepath.Join(path, "social.json"))
	if errors.Is(err, os.ErrNotExist) {
		_, err = h.ExecContext(ctx, "UPDATE profile SET automatic=1 WHERE singleton=1")
		return err
	}
	if err != nil {
		return err
	}
	sum := sha256.Sum256(b)
	_, err = h.ExecContext(ctx, "UPDATE profile SET automatic=1,social_folder=?,social_digest=? WHERE singleton=1", base, sum[:])
	return err
}

func (h *historyDB) socialSnapshot(ctx context.Context, root string, games []game) *annual.SocialSnapshot {
	return readSocialSnapshot(ctx, h.DB, h.region, root, games)
}

func readSocialSnapshot(ctx context.Context, h historyReader, region, root string, games []game) *annual.SocialSnapshot {
	var folder string
	var digest []byte
	err := h.QueryRowContext(ctx, "SELECT social_folder,social_digest FROM profile WHERE singleton=1").Scan(&folder, &digest)
	if err != nil || !filepath.IsLocal(folder) || filepath.Base(folder) != folder || !strings.HasSuffix(folder, "-"+region) {
		return nil
	}
	reports, err := os.OpenRoot(filepath.Join(root, "reports"))
	if err != nil {
		return nil
	}
	defer reports.Close()
	raw, err := fs.ReadFile(reports.FS(), folder+"/social.json")
	sum := sha256.Sum256(raw)
	var old annual.SocialSnapshot
	if err != nil || !bytes.Equal(sum[:], digest) || json.Unmarshal(raw, &old) != nil {
		return nil
	}
	out := &annual.SocialSnapshot{Matches: map[int64]annual.Roster{}, Guests: map[int64][]int{}}
	refs := map[int]int{}
	for _, g := range games {
		row, ok := old.Matches[g.ID]
		if !ok {
			continue
		}
		for _, list := range [][]int{row.Allies, row.Enemies} {
			for i, ref := range list {
				if ref < 0 || ref >= len(old.Names) {
					return nil
				}
				if _, ok := refs[ref]; !ok {
					refs[ref] = len(out.Names)
					out.Names = append(out.Names, old.Names[ref])
				}
				list[i] = refs[ref]
			}
		}
		out.Matches[g.ID] = row
		if visits := old.Guests[g.ID]; len(visits) > 0 {
			out.Guests[g.ID] = visits
		}
	}
	if len(out.Matches) == 0 {
		return nil
	}
	return out
}

func importHistory(ctx context.Context, root, dir, folder string) (*historyDB, error) {
	info, incoming, err := readExport(ctx, folder)
	if err != nil {
		return nil, err
	}
	h, err := prepareHistory(ctx, dir, info.Region, &incoming)
	if err != nil {
		return nil, err
	}
	ok := false
	defer func() {
		if !ok {
			h.Close()
		}
	}()
	current, err := h.read(ctx, 0)
	if err != nil {
		return nil, err
	}
	if err = current.verify(incoming); err != nil {
		return nil, err
	}
	stats, err := h.merge(ctx, incoming.ordered(), incoming.excluded)
	if err != nil {
		return nil, err
	}
	if info.Automatic {
		if err = h.remember(ctx, root, folder); err != nil {
			return nil, err
		}
	}
	fmt.Printf("Imported history | Added %d | Updated %d | Unchanged %d | Total %d\n", stats.Added, stats.Updated, stats.Unchanged, stats.Total)
	ok = true
	return h, nil
}

func (h *historyDB) listHistory(ctx context.Context) error {
	rows, err := h.QueryContext(ctx, "SELECT year,mode,matches,wins,known_results FROM yearly_modes ORDER BY year DESC,matches DESC,mode")
	if err != nil {
		return err
	}
	defer rows.Close()
	total := 0
	for rows.Next() {
		var y, n, wins, known int
		var mode string
		if err = rows.Scan(&y, &mode, &n, &wins, &known); err != nil {
			return err
		}
		total += n
		fmt.Printf("%s | %d | %-12s | %d matches | %d wins in %d known results\n", h.region, y, mode, n, wins, known)
	}
	if err = rows.Err(); err != nil {
		return err
	}
	fmt.Printf("Total | %d matches\n", total)
	return nil
}

func (h *historyDB) report(ctx context.Context, root string, year int) (*report, error) {
	set, err := h.read(ctx, year)
	if err != nil {
		return nil, err
	}
	if len(set.games) == 0 {
		return nil, errors.New("no local matches for the selected year")
	}
	r := newReport(h.region)
	r.LCU.Stop = "not selected"
	r.Stop = "Rebuilt from local history"
	r.games = set.ordered()
	for _, g := range r.games {
		r.add(g, false, false)
	}
	r.Checked, r.CacheHits, r.UniqueIDs = r.Matches, r.Matches, r.Matches
	r.snapshot = h.socialSnapshot(ctx, root, r.games)
	return r, nil
}

func loadHistory(ctx context.Context, root, key, folder string) (*historyDB, error) {
	dir, err := selectProfile(root, key)
	if err != nil {
		return nil, err
	}
	if _, missing := os.Stat(filepath.Join(dir, historyFile)); errors.Is(missing, os.ErrNotExist) && folder == "" {
		folder = lastAuto(root)
		if folder == "" {
			return nil, errors.New("no local history yet. Run an automatic scan or import a matching export with -dir")
		}
	}

	if folder != "" {
		return importHistory(ctx, root, dir, folder)
	}
	return openHistory(ctx, dir, "", nil)
}

func runHistory(ctx context.Context, root, key, folder string, year int, list, open, automatic bool) error {
	h, err := loadHistory(ctx, root, key, folder)
	if err != nil {
		return err
	}
	defer h.Close()
	if automatic {
		var enabled bool
		if err = h.QueryRowContext(ctx, "SELECT automatic FROM profile WHERE singleton=1").Scan(&enabled); err != nil {
			return err
		}
		if !enabled {
			return errors.New("no earlier automatic scan for this profile")
		}
	}
	if list {
		return h.listHistory(ctx)
	}
	r, err := h.report(ctx, root, year)
	if err != nil {
		return err
	}
	dir, err := r.save(root)
	if err != nil {
		return err
	}
	fmt.Printf("Local history | %s | %d matches\n", r.Region, r.Matches)
	return r.writeAnnual(dir, year, open, true)
}
