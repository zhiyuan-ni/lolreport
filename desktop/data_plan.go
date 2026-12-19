package desktop

import (
	"aramreport/probe/annual"
	"context"
	"crypto/sha256"
	"database/sql"
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"reflect"
)

type dataPreview struct {
	Action, Proof, Profile, Region            string
	Added, Updated, Unchanged, Skipped, Total int
	Files                                     int
	Bytes                                     int64
	NewProfile, Social, Exclusions            bool
}

// This stays in the serialized worker. The browser receives counts and a
// one-use confirmation code, never the incoming records or a filesystem path.
type dataPlan struct {
	preview         dataPreview
	target          centerProfile
	source          string
	input, previous [32]byte
	games           []game
	excluded        map[int64]bool
	duplicates      []duplicate
	social          *annual.SocialSnapshot
	automatic       bool
}

func (h *reportCenter) previewJob(plan *dataPlan) {
	plan.preview.Proof = randomCode(24)
	h.mu.Lock()
	h.plan = plan
	h.state.Job.Preview = &plan.preview
	h.mu.Unlock()
}

func inputHash(files inputFiles) [32]byte {
	h := sha256.New()
	for _, file := range []string{"summary.json", "players.csv", "challenges.csv", "backup.zip"} {
		if data, ok := files[file]; ok {
			sum := sha256.Sum256(data)
			h.Write([]byte(file))
			h.Write(sum[:])
		}
	}
	var out [32]byte
	copy(out[:], h.Sum(nil))
	return out
}

func historyHash(set historySet) ([32]byte, error) {
	h := sha256.New()
	var out [32]byte
	e := json.NewEncoder(h)
	if err := e.Encode(set.games); err != nil {
		return out, err
	}
	if err := e.Encode(set.excluded); err != nil {
		return out, err
	}
	copy(out[:], h.Sum(nil))
	return out, nil
}

// An older export may add evidence, but its values must never replace a
// measured result or a verified link in the current record.
func fillHistory(old, extra game) game {
	g := cleanHistory(old)
	if g.SummaryData == nil && extra.SummaryData != nil {
		g.SummaryData = &summaryData{}
	}
	return cleanHistory(enrichGame(cleanHistory(extra), g))
}

func (plan *dataPlan) compare(current, incoming historySet) error {
	v := &plan.preview
	var err error
	plan.previous, err = historyHash(current)
	if err != nil {
		return err
	}
	plan.excluded = map[int64]bool{}
	for id := range incoming.excluded {
		if _, ok := current.games[id]; ok {
			return errConflict
		}
		if !current.excluded[id] {
			plan.excluded[id] = true
		}
	}
	for id, g := range incoming.games {
		if current.excluded[id] {
			v.Skipped++
			continue
		}
		if old, ok := current.games[id]; ok {
			if !sameGame(old, g) {
				return errConflict
			}
			g = fillHistory(old, g)
			if reflect.DeepEqual(old, g) {
				v.Unchanged++
				continue
			}
			v.Updated++
		} else {
			v.Added++
		}
		plan.games = append(plan.games, g)
	}
	v.Exclusions = len(plan.excluded) > 0
	v.Total = len(current.games) + v.Added
	return nil
}

func (h *reportCenter) previewData(ctx context.Context, p centerProfile, q centerRequest) string {
	plan := &dataPlan{source: q.Source}
	v := &plan.preview
	v.Action = q.Kind
	var incoming historySet
	var backup backupData
	if q.Kind != "clean" {
		files := q.files
		var err error
		if q.Source != "" {
			files, err = localInput(h.root, q.Kind, q.Source, p)
			if err != nil {
				return "source"
			}
			plan.input = inputHash(files)
		}
		switch q.Kind {
		case "restore":
			backup, incoming, err = decodeBackup(ctx, files["backup.zip"])
			if err != nil {
				return "backup"
			}
			if p.ID != "" && (p.key != backup.Profile || p.Region != backup.Region) {
				return "mismatch"
			}
			p = centerProfile{ID: profileCode(backup.Profile), key: backup.Profile, Region: backup.Region}
		case "import":
			var info summary
			info, incoming, err = parseExport(ctx, files.open)
			if err != nil || len(incoming.games) == 0 {
				return "source"
			}
			if info.Region != p.Region {
				return "mismatch"
			}
		default:
			return "source"
		}
	}
	v.Profile, v.Region, plan.target = p.ID, p.Region, p
	var current historySet
	dir := filepath.Join(h.root, "private-cache", p.key)
	_, err := os.Lstat(filepath.Join(dir, historyFile))
	if errors.Is(err, os.ErrNotExist) && q.Kind == "restore" {
		current, err = recoverySeed(ctx, h.root, p)
		if err != nil {
			return "archive"
		}
		v.NewProfile = true
		plan.social = backup.Social
		plan.automatic = backup.Automatic
	} else {
		dir, err = selectProfile(h.root, p.key)
		if err != nil {
			return "archive"
		}
		db, err := openHistory(ctx, dir, p.Region, nil)
		if err != nil {
			return "archive"
		}
		defer db.Close()
		current, err = db.read(ctx, 0)
		if err != nil {
			return "archive"
		}
		if q.Kind == "clean" {
			inv := &dataInventory{}
			plan.duplicates, err = inspectDetails(ctx, dir, current, inv)
			if err != nil {
				return "storage"
			}
			v.Files, v.Bytes, v.Total = inv.Duplicates, inv.Reclaimable, len(current.games)
			h.previewJob(plan)
			return ""
		}
		if q.Kind == "import" && current.verify(incoming) != nil {
			return "mismatch"
		}
		if backup.Social != nil && db.socialSnapshot(ctx, h.root, current.ordered()) == nil {
			plan.social = backup.Social
		}
	}
	if err = plan.compare(current, incoming); err != nil {
		return "mismatch"
	}
	v.Social = plan.social != nil
	h.previewJob(plan)
	return ""
}

// Recover a missing database without discarding verified matches still in the
// per-game cache. Never graft a new database onto a stranded SQLite journal.
func recoverySeed(ctx context.Context, root string, p centerProfile) (historySet, error) {
	empty := historySet{games: map[int64]game{}, excluded: map[int64]bool{}}
	parent, err := dataDirectory(root, "private-cache", false)
	if errors.Is(err, os.ErrNotExist) {
		return empty, nil
	}
	if err != nil {
		return empty, err
	}
	dir, err := dataDirectory(parent, p.key, false)
	if errors.Is(err, os.ErrNotExist) {
		return empty, nil
	}
	if err != nil {
		return empty, err
	}
	for _, suffix := range []string{"", "-journal", "-wal", "-shm"} {
		if _, err := os.Lstat(filepath.Join(dir, historyFile+suffix)); !errors.Is(err, os.ErrNotExist) {
			return empty, errProfile
		}
	}
	set, err := legacyHistory(ctx, dir)
	if err != nil {
		return empty, err
	}
	for id, g := range set.games {
		set.games[id] = cleanHistory(g)
	}
	return set, nil
}

func (h *reportCenter) createBackup(ctx context.Context, p centerProfile) string {
	dir, err := selectProfile(h.root, p.key)
	if err != nil {
		return "archive"
	}
	db, err := openHistory(ctx, dir, p.Region, nil)
	if err != nil {
		return "archive"
	}
	defer db.Close()
	set, err := db.read(ctx, 0)
	if err != nil {
		return "archive"
	}
	if len(set.games) == 0 {
		return "empty"
	}
	n, err := saveBackup(ctx, h.root, p, db, set)
	if err != nil {
		return "write"
	}
	h.mu.Lock()
	h.state.Job.Bytes = n
	h.state.Job.Matches = len(set.games)
	h.mu.Unlock()
	return ""
}

func (plan *dataPlan) writeMerge(ctx context.Context, root string, db *historyDB) string {
	tx, err := db.BeginTx(ctx, &sql.TxOptions{Isolation: sql.LevelSerializable})
	if err != nil {
		return "archive"
	}
	defer tx.Rollback()
	current, err := readHistory(ctx, tx, 0)
	if err != nil {
		return "archive"
	}
	if sum, e := historyHash(current); e != nil || sum != plan.previous {
		return "stale"
	}
	if plan.social != nil && readSocialSnapshot(ctx, tx, db.region, root, current.ordered()) != nil {
		return "stale"
	}
	stats, err := mergeHistory(ctx, tx, plan.games, plan.excluded, false)
	if err != nil {
		return "write"
	}
	v := plan.preview
	if stats.Added != v.Added || stats.Updated != v.Updated || stats.Total != v.Total {
		return "stale"
	}
	if plan.automatic {
		if _, err = tx.ExecContext(ctx, "UPDATE profile SET automatic=1 WHERE singleton=1"); err != nil {
			return "write"
		}
	}
	if plan.social != nil {
		// Keep names outside SQLite just as in an automatic scan. A recovered
		// snapshot has a new private directory and is never a CLI scan candidate.
		parent, e := dataDirectory(root, "reports", true)
		if e != nil {
			return "write"
		}
		dir, e := os.MkdirTemp(parent, "recovered-*-"+db.region)
		if e != nil {
			return "write"
		}
		file := filepath.Join(dir, "social.json")
		defer func() {
			if err != nil {
				os.Remove(file)
				os.Remove(dir)
			}
		}()
		var raw []byte
		raw, err = json.Marshal(plan.social)
		if err != nil {
			return "write"
		}
		if err = os.WriteFile(file, raw, 0600); err != nil {
			return "write"
		}
		sum := sha256.Sum256(raw)
		if _, err = tx.ExecContext(ctx, "UPDATE profile SET social_folder=?,social_digest=? WHERE singleton=1", filepath.Base(dir), sum[:]); err != nil {
			return "write"
		}
	}
	if err = tx.Commit(); err != nil {
		return "write"
	}
	return ""
}

func (plan *dataPlan) bootstrap(ctx context.Context, root string) string {
	p := plan.target
	seed, err := recoverySeed(ctx, root, p)
	if err != nil {
		return "stale"
	}
	parent, err := dataDirectory(root, "private-cache", true)
	if err != nil {
		return "write"
	}
	temp, err := os.MkdirTemp(parent, ".restore-*")
	if err != nil {
		return "write"
	}
	defer os.Remove(temp)
	dir, err := dataDirectory(temp, p.key, true)
	if err != nil {
		return "write"
	}
	defer os.Remove(dir)
	file := filepath.Join(dir, historyFile)
	defer os.Remove(file)
	db, err := openHistory(ctx, dir, p.Region, &seed)
	if err != nil {
		return "write"
	}
	problem := plan.writeMerge(ctx, root, db)
	err = db.Close()
	if problem != "" {
		return problem
	}
	if err != nil {
		return "write"
	}
	latest, e := recoverySeed(ctx, root, p)
	if e != nil {
		return "stale"
	}
	if sum, e := historyHash(latest); e != nil || sum != plan.previous {
		return "stale"
	}
	dst := filepath.Join(parent, p.key)
	if _, err = os.Lstat(dst); errors.Is(err, os.ErrNotExist) {
		err = os.Rename(dir, dst)
	} else if err == nil {
		err = publishFile(file, filepath.Join(dst, historyFile))
	}
	if err != nil {
		return "write"
	}
	return ""
}

func (h *reportCenter) removeDuplicates(ctx context.Context, dir string, db *historyDB, plan *dataPlan) string {
	tx, err := db.BeginTx(ctx, nil)
	if err != nil {
		return "archive"
	}
	defer tx.Rollback()
	set, err := readHistory(ctx, tx, 0)
	if err != nil {
		return "archive"
	}
	items, err := inspectDetails(ctx, dir, set, &dataInventory{})
	if err != nil || !reflect.DeepEqual(items, plan.duplicates) {
		return "stale"
	}
	root, err := os.OpenRoot(dir)
	if err != nil {
		return "storage"
	}
	defer root.Close()
	var freed int64
	removed := 0
	for _, item := range items {
		if ctx.Err() != nil {
			break
		}
		name := slot(item.ID) + ".json"
		st, err := root.Lstat(name)
		if err != nil || !st.Mode().IsRegular() || st.Size() != item.Size {
			continue
		}
		raw, err := regularData(filepath.Join(dir, name), item.Size)
		if err != nil || sha256.Sum256(raw) != item.Sum {
			continue
		}
		latest, err := root.Lstat(name)
		if err != nil || !os.SameFile(st, latest) || root.Remove(name) != nil {
			continue
		}
		removed++
		freed += item.Size
	}
	h.mu.Lock()
	h.state.Job.Files = removed
	h.state.Job.Bytes = freed
	h.mu.Unlock()
	if removed != len(items) {
		return "skipped"
	}
	return ""
}

func (h *reportCenter) applyData(ctx context.Context, plan *dataPlan) string {
	p := plan.target
	v := plan.preview
	if plan.source != "" {
		files, err := localInput(h.root, v.Action, plan.source, p)
		if err != nil || inputHash(files) != plan.input {
			return "stale"
		}
	}
	var problem string
	if v.NewProfile {
		problem = plan.bootstrap(ctx, h.root)
	} else {
		dir, err := selectProfile(h.root, p.key)
		if err != nil {
			return "archive"
		}
		db, err := openHistory(ctx, dir, p.Region, nil)
		if err != nil {
			return "archive"
		}
		defer db.Close()
		if v.Action == "clean" {
			return h.removeDuplicates(ctx, dir, db, plan)
		}
		problem = plan.writeMerge(ctx, h.root, db)
	}
	if problem != "" {
		return problem
	}
	h.mu.Lock()
	job := &h.state.Job
	job.Added, job.Updated, job.Unchanged = v.Added, v.Updated, v.Unchanged
	h.mu.Unlock()
	return ""
}
