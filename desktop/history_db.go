package desktop

import (
	"aramreport/probe/annual"
	"bytes"
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strconv"
	"time"

	_ "github.com/ncruces/go-sqlite3/driver"
	_ "github.com/ncruces/go-sqlite3/embed"
)

const historyFile = "history.sqlite"
const historyVersion = 1

var profileKey = regexp.MustCompile(`^[0-9a-f]{24}$`)
var previewFolder = regexp.MustCompile(`^preview-[0-9]+\.[0-9]+\.[0-9]+-(EUW1|EUN1)$`)
var rosterKey = regexp.MustCompile(`^[0-9a-f]{32}$`)
var errProfile = errors.New("history does not match the selected profile and region")
var errConflict = errors.New("conflicting match identity in personal history")

// The primary key is scoped to one profile and platform. Only the typed,
// reduced game projection crosses this boundary. The indexed columns support
// year and mode queries without parsing every roster.
const historySchema = `
CREATE TABLE profile (
 singleton INTEGER PRIMARY KEY CHECK(singleton=1),
 profile_key TEXT NOT NULL, region TEXT NOT NULL,
 automatic INTEGER NOT NULL DEFAULT 0,
 social_folder TEXT, social_digest BLOB
) STRICT;
CREATE TABLE matches (
 game_id INTEGER PRIMARY KEY CHECK(game_id>0),
 created_ms INTEGER NOT NULL CHECK(created_ms>0),
 year INTEGER NOT NULL, mode TEXT NOT NULL,
 queue_id INTEGER NOT NULL, champion_id INTEGER NOT NULL,
 record TEXT NOT NULL CHECK(json_valid(record) AND json_extract(record,'$.ID')=game_id)
) STRICT;
CREATE INDEX matches_by_year ON matches(year, created_ms DESC, game_id DESC);
CREATE INDEX matches_by_mode ON matches(year, mode, champion_id);
CREATE TABLE exclusions (game_id INTEGER PRIMARY KEY) STRICT;
CREATE VIEW yearly_modes AS
 SELECT year,mode,count(*) AS matches,
 sum(json_extract(record,'$.Personal.Won')=1) AS wins,
 sum(json_extract(record,'$.Personal.Won') IN (0,1)) AS known_results,
 min(created_ms) AS first_ms,max(created_ms) AS last_ms
 FROM matches GROUP BY year,mode;
CREATE VIEW challenges AS
 SELECT game_id, j.key AS metric, j.value AS value
 FROM matches, json_each(record,'$.SummaryData.Challenges') AS j
 WHERE j.type IN ('real','integer');
PRAGMA user_version=1;`

type historyDB struct {
	*sql.DB
	region string
}
type historyStats struct {
	Added, Updated, Unchanged, Total int
	recent                           int
}
type historySet struct {
	games    map[int64]game
	excluded map[int64]bool
}

func openHistory(ctx context.Context, dir, region string, seed *historySet) (*historyDB, error) {
	key := filepath.Base(dir)
	if !profileKey.MatchString(key) || (region != "" && region != "EUW1" && region != "EUN1") || (seed != nil && region == "") {
		return nil, errProfile
	}
	path, err := filepath.Abs(filepath.Join(dir, historyFile))
	if err != nil {
		return nil, err
	}
	info, err := os.Lstat(path)
	if err == nil && (!info.Mode().IsRegular() || info.Size() == 0) {
		return nil, errors.New("invalid history database file")
	}
	fresh := errors.Is(err, os.ErrNotExist)
	if err != nil && (!fresh || seed == nil) {
		return nil, err
	}
	db, err := sql.Open("sqlite3", path)
	if err != nil {
		return nil, err
	}
	db.SetMaxOpenConns(1)
	ok := false
	defer func() {
		if !ok {
			db.Close()
		}
	}()
	if _, err = db.ExecContext(ctx, "PRAGMA busy_timeout=5000"); err != nil {
		return nil, err
	}
	tx, err := db.BeginTx(ctx, nil)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()
	var v int
	if err = tx.QueryRowContext(ctx, "PRAGMA user_version").Scan(&v); err != nil {
		return nil, err
	}
	if fresh && v == 0 {
		if _, err = tx.ExecContext(ctx, historySchema); err != nil {
			return nil, err
		}
		if _, err = tx.ExecContext(ctx, "INSERT INTO profile(singleton,profile_key,region) VALUES(1,?,?)", key, region); err != nil {
			return nil, err
		}
		if _, err = mergeHistory(ctx, tx, seed.ordered(), seed.excluded, false); err != nil {
			return nil, err
		}
	} else if v != historyVersion {
		return nil, fmt.Errorf("unsupported history schema version %d", v)
	}
	var savedKey, platform string
	if err = tx.QueryRowContext(ctx, "SELECT profile_key,region FROM profile WHERE singleton=1").Scan(&savedKey, &platform); err != nil {
		return nil, err
	}
	if savedKey != key || (platform != "EUW1" && platform != "EUN1") || (region != "" && platform != region) {
		return nil, errProfile
	}
	if err = tx.Commit(); err != nil {
		return nil, err
	}
	ok = true
	return &historyDB{db, platform}, nil
}

var berlin = func() *time.Location {
	// The annual package embeds tzdata for offline Windows installations.
	loc, err := time.LoadLocation("Europe/Berlin")
	if err != nil {
		panic(err)
	}
	return loc
}()

func historyYear(g game) int { return time.UnixMilli(g.Start).In(berlin).Year() }

func ownerRow(g game) player {
	for _, p := range g.Players {
		if p.Role == "self" {
			return p
		}
	}
	return player{}
}

func historical(g game) bool {
	if g.ID <= 0 || g.Start <= 0 || historyYear(g) > 9999 || g.Personal == nil || !g.recapped() || !g.cacheable() || len(g.Players) > 32 {
		return false
	}
	seen := map[int64]bool{}
	for _, p := range g.Players {
		if p.Participant <= 0 || seen[p.Participant] || p.Champion <= 0 || (p.Role != "self" && p.Role != "ally" && p.Role != "enemy") {
			return false
		}
		seen[p.Participant] = true
	}
	return true
}

func sameGame(a, b game) bool {
	x, y := ownerRow(a), ownerRow(b)
	// CSV creation dates have second precision. A SUMMARY can also supply
	// the actual start timestamp used by an earlier LCU record.
	sameTime := a.Start/1000 == b.Start/1000 ||
		a.SummaryData != nil && a.SummaryData.GameStartTimestamp/1000 == b.Start/1000 ||
		b.SummaryData != nil && b.SummaryData.GameStartTimestamp/1000 == a.Start/1000
	return a.ID == b.ID && a.Queue == b.Queue && sameTime && x.Participant == y.Participant && x.Champion == y.Champion && x.Team == y.Team
}

// Enrichment can fill a field without dropping an older SUMMARY, a known
// zero or verified social links. Never join rosters by array position.
func enrichGame(old, g game) game {
	if old.SummaryData != nil && g.SummaryData == nil {
		old, g = g, old
	}
	if old.Start/1000 == g.Start/1000 && g.Start%1000 == 0 {
		g.Start = old.Start
	}
	if old.SummaryData != nil && g.SummaryData != nil {
		if g.SummaryData.GameStartTimestamp <= 0 {
			g.SummaryData.GameStartTimestamp = old.SummaryData.GameStartTimestamp
		}
		for k, n := range old.SummaryData.Challenges {
			if g.SummaryData.Challenges == nil {
				g.SummaryData.Challenges = map[string]json.Number{}
			}
			if _, ok := g.SummaryData.Challenges[k]; !ok {
				g.SummaryData.Challenges[k] = n
			}
		}
	}
	src, dst := old.Personal.fields(), g.Personal.fields()
	for i, v := range dst {
		if *v < 0 || (i == len(dst)-1 && *v == 0) {
			*v = *src[i]
		}
	}
	if !linkedRoster(g) && linkedRoster(old) {
		for i, p := range g.Players {
			for _, o := range old.Players {
				if p.Participant == o.Participant && p.Role == o.Role && p.Champion == o.Champion && p.Team == o.Team {
					g.Players[i].Link = o.Link
					break
				}
			}
		}
	}
	g.RosterChecked = g.RosterChecked || old.RosterChecked
	return g
}

// Strip unknown challenge keys and untrusted link strings from legacy files.
func cleanHistory(g game) game {
	g.Players = append([]player(nil), g.Players...)
	for i, p := range g.Players {
		if p.Role == "self" || !rosterKey.MatchString(p.Link) {
			g.Players[i].Link = ""
		}
	}
	if s := g.SummaryData; s != nil {
		data := &summaryData{GameStartTimestamp: s.GameStartTimestamp, Challenges: map[string]json.Number{}}
		for _, k := range challengeFields {
			if n, ok := s.Challenges[k]; ok {
				if f, err := n.Float64(); err == nil && f >= 0 && json.Valid([]byte(n)) {
					data.Challenges[k] = n
				}
			}
		}
		g.SummaryData = data
	}
	stats := *g.Personal
	g.Personal = &stats
	return g
}

func (h *historyDB) read(ctx context.Context, year int) (historySet, error) {
	return readHistory(ctx, h.DB, year)
}

type historyReader interface {
	QueryRowContext(context.Context, string, ...any) *sql.Row
	QueryContext(context.Context, string, ...any) (*sql.Rows, error)
}

// A confirmed import rechecks the preview and writes through the same transaction.
func readHistory(ctx context.Context, h historyReader, year int) (historySet, error) {
	set := historySet{map[int64]game{}, map[int64]bool{}}
	if year == 0 {
		rows, err := h.QueryContext(ctx, "SELECT game_id FROM exclusions")
		if err != nil {
			return set, err
		}
		defer rows.Close()
		for rows.Next() {
			var id int64
			if err = rows.Scan(&id); err != nil {
				return set, err
			}
			set.excluded[id] = true
		}
		if err = rows.Err(); err != nil {
			return set, err
		}
	}
	q := "SELECT game_id,year,record FROM matches"
	var args []any
	if year > 0 {
		q += " WHERE year=?"
		args = append(args, year)
	}
	rows, err := h.QueryContext(ctx, q, args...)
	if err != nil {
		return set, err
	}
	defer rows.Close()
	for rows.Next() {
		var id int64
		var y int
		var raw []byte
		if err = rows.Scan(&id, &y, &raw); err != nil {
			return set, err
		}
		var g game
		if json.Unmarshal(raw, &g) != nil || g.ID != id || !historical(g) || y != historyYear(g) || set.excluded[id] {
			return set, errors.New("invalid stored personal match")
		}
		set.games[id] = g
	}
	return set, rows.Err()
}

func (s historySet) ordered() []game {
	out := make([]game, 0, len(s.games))
	for _, g := range s.games {
		out = append(out, g)
	}
	sort.Slice(out, func(i, j int) bool {
		if out[i].Start == out[j].Start {
			return out[i].ID > out[j].ID
		}
		return out[i].Start > out[j].Start
	})
	return out
}

func (h *historyDB) merge(ctx context.Context, games []game, excluded map[int64]bool) (*historyStats, error) {
	return h.mergeBatch(ctx, games, excluded, false)
}

func (h *historyDB) mergeBatch(ctx context.Context, games []game, excluded map[int64]bool, scan bool) (*historyStats, error) {
	tx, err := h.BeginTx(ctx, &sql.TxOptions{Isolation: sql.LevelSerializable})
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()
	stats, err := mergeHistory(ctx, tx, games, excluded, scan)
	if err != nil {
		return nil, err
	}
	if err = tx.Commit(); err != nil {
		return nil, err
	}
	return stats, nil
}

// Mark custom lobbies before merging. Only a suppression key survives so
// old JSON files and later ID-only lists cannot bring the match back.
func mergeHistory(ctx context.Context, tx *sql.Tx, games []game, excluded map[int64]bool, scan bool) (*historyStats, error) {
	for id, skip := range excluded {
		if !skip || id <= 0 {
			continue
		}
		if _, err := tx.ExecContext(ctx, "DELETE FROM matches WHERE game_id=?", id); err != nil {
			return nil, err
		}
		if _, err := tx.ExecContext(ctx, "INSERT OR IGNORE INTO exclusions VALUES(?)", id); err != nil {
			return nil, err
		}
	}
	// Compare every insert with the same pre-scan boundary, even when the
	// client lists matches newest first. Initial scans and imports only seed it.
	var latest int64
	if scan {
		if err := tx.QueryRowContext(ctx, "SELECT coalesce(max(created_ms),0) FROM matches").Scan(&latest); err != nil {
			return nil, err
		}
	}
	find, err := tx.PrepareContext(ctx, "SELECT (SELECT record FROM matches WHERE game_id=?1), EXISTS(SELECT 1 FROM exclusions WHERE game_id=?1)")
	if err != nil {
		return nil, err
	}
	defer find.Close()
	put, err := tx.PrepareContext(ctx, `INSERT INTO matches(game_id,created_ms,year,mode,queue_id,champion_id,record)
 VALUES(?,?,?,?,?,?,?) ON CONFLICT(game_id) DO UPDATE SET created_ms=excluded.created_ms,
 year=excluded.year,mode=excluded.mode,queue_id=excluded.queue_id,champion_id=excluded.champion_id,record=excluded.record`)
	if err != nil {
		return nil, err
	}
	defer put.Close()
	stats := &historyStats{}
	for _, g := range games {
		if !historical(g) {
			continue
		}
		var raw []byte
		var skip bool
		if err = find.QueryRowContext(ctx, g.ID).Scan(&raw, &skip); err != nil {
			return nil, err
		}
		if skip {
			continue
		}
		g = cleanHistory(g)
		if raw != nil {
			var old game
			if json.Unmarshal(raw, &old) != nil || !historical(old) || !sameGame(old, g) {
				return nil, errConflict
			}
			g = enrichGame(old, g)
		}
		b, err := json.Marshal(g)
		if err != nil {
			return nil, err
		}
		if bytes.Equal(raw, b) {
			stats.Unchanged++
			continue
		}
		if _, err = put.ExecContext(ctx, g.ID, g.Start, historyYear(g), annual.ModeOf(g.Queue), g.Queue, ownerRow(g).Champion, string(b)); err != nil {
			return nil, err
		}
		if raw == nil {
			stats.Added++
			if latest > 0 && g.Start > latest {
				if err = addRecentMatch(ctx, tx, g.ID, stats.recent == 0); err != nil {
					return nil, err
				}
				stats.recent++
			}
		} else {
			stats.Updated++
		}
	}
	if err = tx.QueryRowContext(ctx, "SELECT count(*) FROM matches").Scan(&stats.Total); err != nil {
		return nil, err
	}
	return stats, nil
}

func cachedIDs(dir string) ([]int64, error) {
	entries, err := os.ReadDir(dir)
	if err != nil {
		return nil, err
	}
	var ids []int64
	for _, entry := range entries {
		name := entry.Name()
		if !entry.Type().IsRegular() || filepath.Ext(name) != ".json" {
			continue
		}
		id, e := strconv.ParseInt(name[:len(name)-5], 10, 64)
		if e == nil && id > 0 && slot(id)+".json" == name {
			ids = append(ids, id)
		}
	}
	return ids, nil
}
