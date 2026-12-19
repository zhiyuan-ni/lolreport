package desktop

import (
	"aramreport/probe/annual"
	"bytes"
	"context"
	"database/sql"
	"time"
)

// This optional index belongs to the same transaction and profile as matches.
// A no-op scan leaves the last nonempty batch intact. Only IDs are retained.
func addRecentMatch(ctx context.Context, tx *sql.Tx, id int64, first bool) error {
	if first {
		if _, err := tx.ExecContext(ctx, "CREATE TABLE IF NOT EXISTS recent_scan (game_id INTEGER PRIMARY KEY) STRICT"); err != nil {
			return err
		}
		if _, err := tx.ExecContext(ctx, "DELETE FROM recent_scan"); err != nil {
			return err
		}
	}
	_, err := tx.ExecContext(ctx, "INSERT INTO recent_scan VALUES(?)", id)
	return err
}

// Intersect the index with the currently verified archive. Retractions can
// invalidate an old ID. Old installations have no index until their next scan.
func (h *historyDB) recentMatches(ctx context.Context, games []game) ([]game, bool, error) {
	var exists bool
	if err := h.QueryRowContext(ctx, "SELECT EXISTS(SELECT 1 FROM sqlite_schema WHERE type='table' AND name='recent_scan')").Scan(&exists); err != nil {
		return nil, false, err
	}
	if exists {
		rows, err := h.QueryContext(ctx, "SELECT game_id FROM recent_scan")
		if err != nil {
			return nil, false, err
		}
		defer rows.Close()
		ids := make(map[int64]bool)
		for rows.Next() {
			var id int64
			if err := rows.Scan(&id); err != nil {
				return nil, false, err
			}
			ids[id] = true
		}
		if err := rows.Err(); err != nil {
			return nil, false, err
		}
		var batch []game
		for _, g := range games {
			if ids[g.ID] {
				batch = append(batch, g)
			}
		}
		if len(batch) > 0 {
			return batch, true, nil
		}
	}
	return games[:min(10, len(games))], false, nil
}

type recentPreview struct {
	latestID             int64
	Scan                 bool
	Matches, Wins, Known int
	First, Last          string
	Hero                 centerPick
	Results              []int
}

func previewRecent(batch []game, scan bool) *recentPreview {
	if len(batch) == 0 {
		return nil
	}
	day := func(g game) string { return time.UnixMilli(g.Start).In(berlin).Format(time.DateOnly) }
	p := &recentPreview{latestID: batch[0].ID, Scan: scan, Matches: len(batch), First: day(batch[len(batch)-1]), Last: day(batch[0])}
	counts := map[int]int{}
	for _, g := range batch {
		id := int(ownerRow(g).Champion)
		counts[id]++
		outcome := -1
		if w := g.Personal.Won; w == 0 || w == 1 {
			p.Known++
			p.Wins += int(w)
			outcome = int(w)
		}
		if len(p.Results) < 12 {
			p.Results = append(p.Results, outcome)
		}
	}
	for _, g := range batch {
		id := int(ownerRow(g).Champion)
		if counts[id] > p.Hero.Matches {
			p.Hero = centerPick{ID: id, Names: annual.CenterHeroNames(id), Matches: counts[id]}
		}
	}
	return p
}

// Compare only with earlier matches in the same Berlin calendar year and mode.
// Send aggregate benchmarks, never old matches, names or account identifiers.
func recentScope(all, batch []game, scan bool) annual.RecentScope {
	scope := annual.RecentScope{Scan: scan, Previous: map[string]map[string]int64{}}
	for _, g := range batch {
		key := annual.RecentGroup(historyYear(g), g.Queue)
		scope.Previous[key] = map[string]int64{}
	}
	cutoff := batch[len(batch)-1].Start
	for _, g := range all {
		if g.Start >= cutoff {
			continue
		}
		best := scope.Previous[annual.RecentGroup(historyYear(g), g.Queue)]
		if best == nil {
			continue
		}
		s := g.Personal
		for k, n := range map[string]int64{"damage": s.Damage, "kills": s.Kills, "assists": s.Assists, "taken": s.Taken, "pentas": s.Pentas, "placement": s.Placement} {
			if n < 0 || n > 1<<31 || k == "placement" && n == 0 {
				continue
			}
			old, known := best[k]
			if !known || k == "placement" && n < old || k != "placement" && n > old {
				best[k] = n
			}
		}
	}
	return scope
}

func (h *reportCenter) openRecent(ctx context.Context, p centerProfile, language string) string {
	db, err := loadHistory(ctx, h.root, p.key, "")
	if err != nil {
		return "archive"
	}
	defer db.Close()
	if db.region != p.Region {
		return "archive"
	}
	set, err := db.read(ctx, 0)
	if err != nil {
		return "archive"
	}
	all := set.ordered()
	batch, scan, err := db.recentMatches(ctx, all)
	if err != nil {
		return "archive"
	}
	if len(batch) == 0 || scan != p.Recent.Scan || len(batch) != p.Recent.Matches || batch[0].ID != p.Recent.latestID {
		return "stale"
	}
	scope := recentScope(all, batch, scan)
	r := newReport(p.Region)
	r.games = batch
	return h.presentSelection(ctx, p, r, "LOLReport-Recent-", func(folder string, rows *bytes.Buffer) (string, error) {
		return annual.BuildRecent(folder, p.Region, language, rows, scope)
	})
}
