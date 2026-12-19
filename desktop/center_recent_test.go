package desktop

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

// Simulate the real automatic scan pipeline, including its profile recheck,
// without a League installation or a real player's data.
func TestRecentScan(t *testing.T) {
	h := newCenter(t.Context(), t.TempDir(), "", false)
	ids := []int{1}
	c := mock(t, func(w http.ResponseWriter, q *http.Request) {
		switch {
		case strings.HasSuffix(q.URL.Path, "/friends"):
			fmt.Fprint(w, "[]")
		case strings.HasSuffix(q.URL.Path, "/matches"):
			var matches []object
			for _, id := range ids {
				matches = append(matches, object{"gameId": id, "queueId": 440})
			}
			json.NewEncoder(w).Encode(object{"games": matches})
		case strings.Contains(q.URL.Path, "/games/"):
			var id int
			fmt.Sscan(filepath.Base(q.URL.Path), &id)
			g := modeGame(id, 440, 0, 0, 0, 0)
			g["gameCreation"] = time.Date(2026, 1, 10+id, 12, 0, 0, 0, time.UTC).UnixMilli()
			json.NewEncoder(w).Encode(g)
		default:
			w.WriteHeader(404)
		}
	})
	c.europe.Transport = handler(func(q *http.Request) *http.Response {
		w := httptest.NewRecorder()
		fmt.Fprint(w, "[]")
		return w.Result()
	})
	h.detect = func(context.Context) (*client, error) { return c, nil }
	p := waitJob(t, h, "refresh", centerRequest{}).Profiles[0]
	q := centerRequest{Profile: p.ID}
	if h.start("recent", q) {
		t.Fatal("empty archive accepted")
	}
	s := waitJob(t, h, "scan", q)
	if s.Job.Status != "done" || s.Job.Recent != 0 || s.Profiles[0].Recent == nil || s.Profiles[0].Recent.Scan {
		t.Fatal("initial scan must offer history, not a new batch", s.Job)
	}
	ids = []int{3, 2, 1}
	s = waitJob(t, h, "scan", q)
	if s.Job.Status != "done" || s.Job.Recent != 2 || s.Job.Added != 2 || s.Profiles[0].Recent.Matches != 2 || !s.Profiles[0].Recent.Scan {
		t.Fatal("wrong incremental batch", s.Job)
	}
	s = waitJob(t, h, "scan", q)
	if s.Job.Recent != 0 || s.Job.Added != 0 || !s.Profiles[0].Recent.Scan || s.Profiles[0].Recent.Matches != 2 {
		t.Fatal("an empty scan replaced the last batch")
	}
	if h.start("recent", centerRequest{Profile: "another"}) || h.start("recent", centerRequest{Profile: p.ID, Source: "../other"}) {
		t.Fatal("untrusted request accepted")
	}
	h = newCenter(t.Context(), h.root, "", true)
	h.open = func(string) error { t.Error("opened a browser"); return nil }
	waitJob(t, h, "refresh", centerRequest{})
	s = waitJob(t, h, "recent", q)
	path := viewedFile(t, h, s)
	if filepath.Base(path) != "LOLReport-Recent.html" || s.Job.Matches != 2 || s.Job.Output == "" {
		t.Fatal("wrong report", s.Job)
	}
	html, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	_, doc, ok := bytes.Cut(html, []byte(`<script id="data" type="application/json">`))
	doc, _, end := bytes.Cut(doc, []byte("</script>"))
	var report struct {
		Recent struct{ Scan bool }
		Games  []struct{ Date string }
	}
	if !ok || !end || json.Unmarshal(doc, &report) != nil || !report.Recent.Scan || len(report.Games) != 2 || report.Games[1].Date != "2026-01-12" {
		t.Fatal("the reader included the wrong matches")
	}
	raw, _ := json.Marshal(s)
	for _, bad := range []string{"private-identifier", "MatchName", "game_id", "history.sqlite", `"gameID"`, `"Contacts":`, `"Years":null`} {
		if bytes.Contains(doc, []byte(bad)) || bytes.Contains(raw, []byte(bad)) {
			t.Fatal("unexpected data", bad)
		}
	}
	if bytes.Contains(html, []byte(`id="share-frame"`)) {
		t.Fatal("unexpected full report export template")
	}
}

func TestRecentBatchBoundaries(t *testing.T) {
	ctx := t.Context()
	_, dir := historyWorkspace(t)
	h := testHistory(t, dir)
	match := func(id, offset int) game {
		g := historyFixture(t, id)
		g.Start = time.Date(2025, 12, 31, 22, 55+offset, 0, 0, time.UTC).UnixMilli()
		return g
	}
	read := func(scan bool, ids ...int64) {
		t.Helper()
		archive, err := h.read(ctx, 0)
		if err != nil {
			t.Fatal(err)
		}
		rows, tracked, err := h.recentMatches(ctx, archive.ordered())
		if err != nil || tracked != scan || len(rows) != len(ids) {
			t.Fatal("wrong selection", tracked, len(rows), err)
		}
		for i, id := range ids {
			if rows[i].ID != id {
				t.Fatal("wrong game", i, rows[i].ID, id)
			}
		}
	}
	var seed []game
	for i := 1; i <= 12; i++ {
		seed = append(seed, match(i, i-12))
	}
	seed[11].Personal.Won = -1
	if _, err := h.mergeBatch(ctx, seed, nil, true); err != nil {
		t.Fatal(err)
	}
	read(false, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3)
	custom := match(20, 30)
	custom.Queue = 0
	a, b := match(13, 1), match(14, 10)
	b.Personal.Won = -1
	stats, err := h.mergeBatch(ctx, []game{b, match(15, -60), a, a, custom, match(12, 0), match(16, 0)}, nil, true)
	if err != nil || stats.Added != 4 || stats.Updated != 1 || stats.recent != 2 {
		t.Fatal("incorrect delta", stats, err)
	}
	read(true, 14, 13)
	preview := previewRecent([]game{b, a}, true)
	if preview.First != "2025-12-31" || preview.Last != "2026-01-01" || preview.Known != 1 || preview.Wins != 1 {
		t.Fatal("bad dates or unknown outcomes", preview)
	}
	if _, err = h.merge(ctx, []game{match(17, 11)}, nil); err != nil {
		t.Fatal(err)
	}
	read(true, 14, 13)
	if _, err = h.mergeBatch(ctx, []game{match(18, 15), match(12, 25)}, nil, true); !errors.Is(err, errConflict) {
		t.Fatal("expected conflict", err)
	}
	read(true, 14, 13)
	if _, err = h.mergeBatch(ctx, []game{match(19, 15)}, nil, true); err != nil {
		t.Fatal(err)
	}
	read(true, 19)
	if _, err = h.merge(ctx, nil, map[int64]bool{19: true}); err != nil {
		t.Fatal(err)
	}
	read(false, 17, 14, 13, 16, 12, 11, 10, 9, 8, 7)
}

func TestRecentRecordsByYearAndMode(t *testing.T) {
	makeGame := func(i, year int, queue, kills, place int64) game {
		g := historyFixture(t, i)
		g.Start = time.Date(year, 2, i, 0, 0, 0, 0, time.UTC).UnixMilli()
		g.Queue = queue
		g.Personal.Kills = kills
		g.Personal.Placement = place
		return g
	}
	batch := []game{makeGame(8, 2026, 420, 12, 0), makeGame(7, 2026, 1700, 3, 1)}
	all := []game{makeGame(1, 2025, 420, 80, 0), makeGame(2, 2026, 450, 50, 0), makeGame(3, 2026, 440, 5, 0),
		makeGame(4, 2026, 420, -1, 0), makeGame(5, 2026, 1700, 7, 2), makeGame(6, 2026, 1700, 8, 4)}
	previous := recentScope(append(all, batch...), batch, true).Previous
	if len(previous) != 2 || previous["2026/ranked"]["kills"] != 5 || previous["2026/arena"]["placement"] != 2 {
		t.Fatal("personal best crossed a year, mode or scan", previous)
	}
}
