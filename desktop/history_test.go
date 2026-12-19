package desktop

import (
	"aramreport/probe/annual"
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func historyFixture(t *testing.T, id int) game {
	t.Helper()
	g, err := analyze(modeGame(id, 440, 0, 0, 0, 0), int64(id), "EUW1", "private-identifier")
	if err != nil || !historical(g) {
		t.Fatal("invalid fixture", err)
	}
	return g
}

func historyWorkspace(t *testing.T) (string, string) {
	t.Helper()
	root := t.TempDir()
	dir := cacheDir(root, &client{platform: "EUW1", owner: "private-identifier"})
	if e := os.MkdirAll(dir, 0700); e != nil {
		t.Fatal(e)
	}
	return root, dir
}

func testHistory(t *testing.T, dir string) *historyDB {
	t.Helper()
	h, err := prepareHistory(t.Context(), dir, "EUW1", nil)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { h.Close() })
	return h
}

func TestHistoryDatabase(t *testing.T) {
	t.Run("ARAM-114 initial migration scopes the database and rejects incomplete or sensitive inputs", func(t *testing.T) {
		ctx := t.Context()
		root, dir := historyWorkspace(t)
		g := historyFixture(t, 1)
		g.Players[0].Link = strings.Repeat("a", 32)
		g.Players[1].Link = "private-identifier"
		g.SummaryData = &summaryData{GameStartTimestamp: g.Start, Challenges: map[string]json.Number{"snowballsHit": "0", "secret": "5", "soloKills": "-1"}}
		duplicate := historyFixture(t, 2)
		duplicate.Players[1].Participant = duplicate.Players[0].Participant
		unknown := historyFixture(t, 3)
		unknown.Players[0].Role = "unknown"
		custom := historyFixture(t, 4)
		custom.Queue = 3270
		for _, row := range []game{g, duplicate, unknown, custom, {ID: 5, Queue: 440}} {
			if err := saveDetail(dir, row); err != nil {
				t.Fatal(err)
			}
		}
		path := filepath.Join(dir, "1.json")
		before, _ := os.ReadFile(path)
		h := testHistory(t, dir)
		set, err := h.read(ctx, 0)
		if err != nil || len(set.games) != 1 || !set.excluded[4] {
			t.Fatal("migration scope", err)
		}
		row := set.games[1]
		if row.Players[0].Link != "" || row.Players[1].Link != "" || len(row.SummaryData.Challenges) != 1 || row.SummaryData.Challenges["snowballsHit"] != "0" {
			t.Fatal("private fields or missing zero")
		}
		var n int
		if e := h.QueryRow("SELECT count(*) FROM challenges WHERE value=0").Scan(&n); e != nil || n != 1 {
			t.Fatal("challenge count", e)
		}
		if _, e := openHistory(ctx, dir, "EUN1", nil); !errors.Is(e, errProfile) {
			t.Fatal("platform mismatch accepted", e)
		}
		if _, e := selectProfile(root, "../bad"); e == nil {
			t.Fatal("invalid selector accepted")
		}
		other := filepath.Join(root, "private-cache", strings.Repeat("b", 24))
		if e := os.Mkdir(other, 0700); e != nil {
			t.Fatal(e)
		}
		if _, e := selectProfile(root, ""); e == nil {
			t.Fatal("ambiguous profile default")
		}
		if path, e := selectProfile(root, filepath.Base(dir)); e != nil || path != dir {
			t.Fatal("explicit selection failed", e)
		}
		if e := h.Close(); e != nil {
			t.Fatal(e)
		}
		raw, e := os.ReadFile(filepath.Join(dir, historyFile))
		if e != nil || !bytes.HasPrefix(raw, []byte("SQLite format 3")) || bytes.Contains(raw, []byte("private-identifier")) {
			t.Fatal("unexpected sqlite output", e)
		}
		if e = os.WriteFile(filepath.Join(other, historyFile), raw, 0600); e != nil {
			t.Fatal(e)
		}
		if _, e = openHistory(ctx, other, "EUW1", nil); !errors.Is(e, errProfile) {
			t.Fatal("moved database accepted", e)
		}
		after, _ := os.ReadFile(path)
		if !bytes.Equal(before, after) {
			t.Fatal("legacy input modified")
		}
	})

	t.Run("ARAM-115 duplicate scans, rollback, enrichment and durable custom exclusion", func(t *testing.T) {
		ctx := t.Context()
		_, dir := historyWorkspace(t)
		h := testHistory(t, dir)
		g := historyFixture(t, 1)
		g.Personal.Kills = 0
		g.SummaryData = &summaryData{GameStartTimestamp: g.Start + 20000, Challenges: map[string]json.Number{"skillshotsHit": "1.5"}}
		for i := 1; i < len(g.Players); i++ {
			g.Players[i].Link = strings.Repeat(string(rune('a'+i)), 32)
		}
		s, err := h.merge(ctx, []game{g}, nil)
		if err != nil || s.Added != 1 || s.Total != 1 {
			t.Fatal(s, err)
		}
		old := historyFixture(t, 1)
		old.Personal.Kills = -1
		s, err = h.merge(ctx, []game{old}, nil)
		if err != nil || s.Unchanged != 1 {
			t.Fatal(s, err)
		}
		conflict := historyFixture(t, 1)
		conflict.Players[0].Champion += 1
		if _, err = h.merge(ctx, []game{historyFixture(t, 2), conflict}, map[int64]bool{3: true}); !errors.Is(err, errConflict) {
			t.Fatal(err)
		}
		set, err := h.read(ctx, 0)
		if err != nil || len(set.games) != 1 || set.excluded[3] || !linkedRoster(set.games[1]) || set.games[1].Personal.Kills != 0 {
			t.Fatal("failed transaction leaked", err)
		}
		cancelled, cancel := context.WithCancel(ctx)
		cancel()
		if _, e := h.merge(cancelled, []game{historyFixture(t, 4)}, nil); e == nil {
			t.Fatal("cancelled transaction persisted")
		}
		if _, err = h.merge(ctx, nil, map[int64]bool{1: true}); err != nil {
			t.Fatal(err)
		}
		s, err = h.merge(ctx, []game{g}, nil)
		if err != nil || s.Total != 0 {
			t.Fatal("custom record restored", s, err)
		}
	})

	t.Run("ARAM-115 deep collection reuses the database after loss of legacy details", func(t *testing.T) {
		ids := []int{1, 2}
		requests := 0
		c := summaryClient(t, &ids, nil, func(w http.ResponseWriter, q *http.Request) {
			requests++
			json.NewEncoder(w).Encode(object{"games": []object{summaryFixture(1), summaryFixture(2)}})
		})
		root := t.TempDir()
		for i := range 2 {
			ctx := t.Context()
			r := newReport(c.platform)
			h, e := r.useHistory(ctx, root, c)
			if e != nil {
				t.Fatal(e)
			}
			r.scan(ctx, c, "deep", false, root)
			if e = r.syncHistory(ctx, h); e != nil {
				t.Fatal(e)
			}
			h.Close()
			if r.Matches != 2 || requests != 1 || r.History.Total != 2 || r.Collection.Archived != i || r.SGP.UniqueIDs != 2-i {
				t.Fatal(i, r.Matches, requests, r.History, r.Collection)
			}
			if i == 0 {
				for _, file := range []string{"1.json", "2.json"} {
					if e := os.Remove(filepath.Join(cacheDir(root, c), file)); e != nil {
						t.Fatal(e)
					}
				}
				ids = []int{1}
			}
		}
	})

	t.Run("ARAM-115 custom-only lists retire stale matches and never restore them from JSON", func(t *testing.T) {
		ctx := t.Context()
		_, dir := historyWorkspace(t)
		if err := saveDetail(dir, historyFixture(t, 1)); err != nil {
			t.Fatal(err)
		}
		h := testHistory(t, dir)
		r := newReport("EUW1")
		r.Stop = noListedMatches
		r.from[1] = origins{LCU: true, custom: true}
		if !r.canSyncHistory() {
			t.Fatal("skipped a custom-only list")
		}
		if err := r.syncHistory(ctx, h); err != nil {
			t.Fatal(err)
		}
		s, err := h.read(ctx, 0)
		if err != nil || len(s.games) != 0 || !s.excluded[1] {
			t.Fatal("stale lobby persisted", err)
		}
		r.library = &s
		if _, ok := r.detail(dir, 1); ok {
			t.Fatal("legacy custom lobby restored")
		}
		r.Stop = "the signed-in account changed"
		if r.canSyncHistory() {
			t.Fatal("unsafe profile sync")
		}
	})
	t.Run("ARAM-114 preserve unsupported databases and reject malformed history files", func(t *testing.T) {
		_, dir := historyWorkspace(t)
		h := testHistory(t, dir)
		if _, err := h.Exec("PRAGMA user_version=999"); err != nil {
			t.Fatal(err)
		}
		h.Close()
		p := filepath.Join(dir, historyFile)
		old, _ := os.ReadFile(p)
		if _, e := openHistory(t.Context(), dir, "", nil); e == nil {
			t.Fatal("unsupported version accepted")
		}
		current, _ := os.ReadFile(p)
		if !bytes.Equal(current, old) {
			t.Fatal("newer archive was modified")
		}
		if e := os.WriteFile(p, []byte("malformed history"), 0600); e != nil {
			t.Fatal(e)
		}
		if _, e := openHistory(t.Context(), dir, "", nil); e == nil {
			t.Fatal("malformed database accepted")
		}
		current, _ = os.ReadFile(p)
		if string(current) != "malformed history" {
			t.Fatal("damaged archive was overwritten")
		}
	})
	t.Run("ARAM-116 explicit imports require matching self evidence and retain challenge precision", func(t *testing.T) {
		ctx := t.Context()
		root, dir := historyWorkspace(t)
		first := historyFixture(t, 1)
		second := historyFixture(t, 2)
		second.SummaryData = &summaryData{GameStartTimestamp: second.Start + 500, Challenges: map[string]json.Number{"snowballsHit": "0", "damagePerMinute": "345.625"}}
		r := newReport("EUW1")
		r.games = []game{first, second}
		r.Automatic = true
		for _, g := range r.games {
			r.add(g, true, false)
		}
		folder, e := r.save(root)
		if e != nil {
			t.Fatal(e)
		}
		if _, err := importHistory(ctx, root, dir, folder); err == nil {
			t.Fatal("unlinked export accepted")
		}
		if _, err := os.Stat(filepath.Join(dir, historyFile)); !errors.Is(err, os.ErrNotExist) {
			t.Fatal("unverified profile was bound")
		}
		if e := saveDetail(dir, first); e != nil {
			t.Fatal(e)
		}
		for range 2 {
			h, e := importHistory(ctx, root, dir, folder)
			if e != nil {
				t.Fatal(e)
			}
			set, e := h.read(ctx, 0)
			h.Close()
			if e != nil || len(set.games) != 2 || set.games[2].SummaryData.Challenges["damagePerMinute"] != "345.625" || set.games[1].SummaryData != nil {
				t.Fatal("failed to repeat import", e)
			}
		}
		file := filepath.Join(folder, "players.csv")
		b, _ := os.ReadFile(file)
		if err := os.WriteFile(file, bytes.Replace(b, []byte(",self,1,"), []byte(",self,9,"), 1), 0600); err != nil {
			t.Fatal(err)
		}
		if _, err := importHistory(ctx, root, dir, folder); !errors.Is(err, errConflict) {
			t.Fatal("conflicting account accepted", err)
		}
	})

	t.Run("ARAM-117 offline years use Berlin time and verify the private social snapshot", func(t *testing.T) {
		ctx := t.Context()
		root, dir := historyWorkspace(t)
		h := testHistory(t, dir)
		a, b := historyFixture(t, 1), historyFixture(t, 2)
		a.Start = time.Date(2025, 12, 31, 22, 59, 59, 0, time.UTC).UnixMilli()
		b.Start = a.Start + 1000
		if _, err := h.merge(ctx, []game{a, b}, nil); err != nil {
			t.Fatal(err)
		}
		if e := runHistory(ctx, root, "", "", 0, false, false, true); e == nil {
			t.Fatal("automatic fallback without a previous automatic scan")
		}
		r := newReport("EUW1")
		r.snapshot = &annual.SocialSnapshot{
			Names:   []annual.Contact{{Name: "Old", Friend: true}, {Name: "Recent", Friend: true}},
			Matches: map[int64]annual.Roster{1: {Allies: []int{0}, Enemies: []int{}}, 2: {Allies: []int{1}, Enemies: []int{}}},
			Guests:  map[int64][]int{1: {-7}, 2: {7}},
		}
		folder, e := r.save(root)
		if e != nil {
			t.Fatal(e)
		}
		if e = h.remember(ctx, root, folder); e != nil {
			t.Fatal(e)
		}
		old, e := h.report(ctx, root, 2025)
		if e != nil || old.Matches != 1 || old.games[0].ID != 1 || old.snapshot == nil || len(old.snapshot.Names) != 1 || old.snapshot.Names[0].Name != "Old" {
			t.Fatal("incorrect year or references", e)
		}
		t.Run("ARAM-161 restore signed guest references only for verified matches in the requested year", func(t *testing.T) {
			guests := old.snapshot.Guests
			if len(guests) != 1 || len(guests[1]) != 1 || guests[1][0] != -7 {
				t.Fatal("wrong gallery guests restored from verified snapshot")
			}
		})
		if _, e = h.report(ctx, root, 2024); e == nil {
			t.Fatal("empty year accepted")
		}
		if e = os.WriteFile(filepath.Join(folder, "social.json"), []byte("{}"), 0600); e != nil {
			t.Fatal(e)
		}
		recent, e := h.report(ctx, root, 2026)
		if e != nil || recent.Matches != 1 || recent.games[0].ID != 2 || recent.snapshot != nil {
			t.Fatal("unexpected social snapshot", e)
		}
		if e = runHistory(ctx, root, "", "", 0, false, false, true); e != nil {
			t.Fatal(e)
		}
		files, e := filepath.Glob(filepath.Join(root, "reports", "*", "LOLReport-*-offline.html"))
		if e != nil || len(files) != 2 {
			t.Fatal("missing reports", e)
		}
		for _, file := range files {
			raw, err := os.ReadFile(file)
			if err != nil || !bytes.Contains(raw, []byte(`"Years":[{"Year":2026,"Matches":1},{"Year":2025,"Matches":1}]`)) || bytes.Contains(raw, []byte(filepath.Base(dir))) {
				t.Fatal("invalid year selector or privacy boundary", err)
			}
			if !bytes.Contains(raw, []byte(`"Comparison":{"Periods":{"2025":`)) ||
				!bytes.Contains(raw, []byte(`"2026":{"all":`)) || bytes.Contains(raw, []byte(`"ComparisonRefs":`)) {
				t.Fatal("offline comparison missing or unverified social references restored")
			}
		}
	})
}
