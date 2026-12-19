package desktop

import (
	"aramreport/probe/annual"
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func waitJob(t *testing.T, hub *reportCenter, action string, q centerRequest) centerState {
	t.Helper()
	if !hub.start(action, q) {
		t.Fatal("rejected action", action)
	}
	hub.workers.Wait()
	return hub.snapshot()
}

func viewedFile(t *testing.T, h *reportCenter, state centerState) string {
	t.Helper()
	if state.Job.Status != "done" || h.view == nil || state.Job.Viewer == "" || h.view.key != state.Job.Viewer {
		t.Fatal("report was not ready in the app window", state.Job.Status, state.Job.Problem)
	}
	return filepath.Join(h.view.bundle.folder, h.view.entry)
}

func TestReportCenter(t *testing.T) {
	t.Run("ARAM-213 local year cards use personal non-custom games, Berlin dates and known outcomes", func(t *testing.T) {
		a, b, c, d := historyFixture(t, 1), historyFixture(t, 2), historyFixture(t, 3), historyFixture(t, 4)
		a.Start = time.Date(2025, 12, 31, 23, 5, 0, 0, time.UTC).UnixMilli()
		b.Start = a.Start + 60000
		c.Start = a.Start - 3600000
		d.Queue = 0
		a.Personal.Won = 1
		b.Personal.Won = -1
		c.Personal.Won = 0
		b.Queue = 450
		rows := centerYears([]game{c, b, d, a})
		if len(rows) != 2 || rows[0].Matches != 2 || rows[0].Known != 1 || rows[0].Wins != 1 || rows[0].Last != "2026-01-01" ||
			rows[0].Days != 1 || len(rows[0].Modes) != 2 || rows[1].Year != 2025 || rows[1].Matches != 1 || rows[0].Heroes[0].Matches != 2 {
			t.Fatalf("unexpected year summaries %#v", rows)
		}
	})
	t.Run("ARAM-214 first launch, other profiles, unavailable archives and private identifiers", func(t *testing.T) {
		ctx := t.Context()
		root, dir := historyWorkspace(t)
		h := newCenter(ctx, root, "", true)
		if len(waitJob(t, h, "refresh", centerRequest{}).Profiles) != 0 || h.start("scan", centerRequest{}) {
			t.Fatal("uninitialized profiles must stay empty offline")
		}
		db := testHistory(t, dir)
		if _, err := db.merge(ctx, []game{historyFixture(t, 1)}, nil); err != nil {
			t.Fatal(err)
		}
		other := cacheDir(root, &client{owner: "different", platform: "EUN1"})
		if err := os.MkdirAll(other, 0700); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(filepath.Join(other, historyFile), []byte("broken"), 0600); err != nil {
			t.Fatal(err)
		}
		profiles, err := centerProfiles(ctx, root, filepath.Base(dir), "EUW1")
		if err != nil || len(profiles) != 2 {
			t.Fatal("profile inventory", err)
		}
		for _, p := range profiles {
			if p.Connected && (p.Region != "EUW1" || p.Unavailable || len(p.Years) != 1) {
				t.Fatal("wrong connected profile")
			}
			if !p.Connected && (!p.Unavailable || len(p.Years) != 0) {
				t.Fatal("broken archive must stay isolated")
			}
		}
		raw, _ := json.Marshal(profiles)
		for _, private := range []string{filepath.Base(dir), filepath.Base(other), "private-identifier", "private-name", "game_id", "history.sqlite", "Players", root} {
			if bytes.Contains(raw, []byte(private)) {
				t.Fatal("profile information leaked")
			}
		}
	})
	t.Run("ARAM-215 cancelled and switched scans cannot publish another profile", func(t *testing.T) {
		h := newCenter(t.Context(), t.TempDir(), "", false)
		active := &client{platform: "EUW1", owner: "private-identifier"}
		h.detect = func(context.Context) (*client, error) { return active, nil }
		p := waitJob(t, h, "refresh", centerRequest{}).Profiles[0]
		q := centerRequest{Profile: p.ID}
		h.detect = func(ctx context.Context) (*client, error) { <-ctx.Done(); return nil, ctx.Err() }
		if !h.start("scan", q) || h.start("refresh", q) || h.start("scan", q) || !h.stopScan() {
			t.Fatal("job serialization and cancellation")
		}
		h.workers.Wait()
		if h.snapshot().Job.Status != "canceled" || h.stopScan() {
			t.Fatal("cancellation lost")
		}
		h.detect = func(context.Context) (*client, error) { return &client{owner: "other", platform: "EUW1"}, nil }
		s := waitJob(t, h, "scan", q)
		if s.Job.Problem != "changed" || s.Profiles[0].ID == q.Profile || h.start("scan", q) {
			t.Fatal("switched account was accepted")
		}
		if _, err := os.Stat(filepath.Join(h.root, "private-cache")); !os.IsNotExist(err) {
			t.Fatal("scan started under the wrong account")
		}
	})
	t.Run("ARAM-216 scan and retry share cache and expose real progress", func(t *testing.T) {
		ctx := t.Context()
		h := newCenter(ctx, t.TempDir(), "", false)
		calls := 0
		c := mock(t, func(w http.ResponseWriter, q *http.Request) {
			switch {
			case strings.HasSuffix(q.URL.Path, "/friends"):
				fmt.Fprint(w, "[]")
			case strings.HasSuffix(q.URL.Path, "/matches"):
				fmt.Fprint(w, `{"games":[{"gameId":7,"queueId":440},{"gameId":8,"queueId":0}]}`)
			case strings.HasSuffix(q.URL.Path, "/games/7"):
				calls++
				json.NewEncoder(w).Encode(modeGame(7, 440, 0, 0, 0, 0))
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
		if !p.Connected || len(p.Years) != 0 {
			t.Fatal("incorrect first-run profile")
		}
		for index := 0; index < 2; index++ {
			s := waitJob(t, h, "scan", centerRequest{Profile: p.ID})
			job := s.Job
			if job.Status != "done" || job.Added != 1-index || job.Checked != 1 || job.Total != 1 || job.Cached != index || job.Matches != 1 ||
				len(s.Profiles) != 1 || len(s.Profiles[0].Years) != 1 || s.Profiles[0].Years[0].Matches != 1 || calls != 1 {
				t.Fatal("incorrect scan totals", job, calls)
			}
		}
	})
	t.Run("ARAM-217 trusted year links, session reuse and altered report rejection", func(t *testing.T) {
		root, dir := historyWorkspace(t)
		h := newCenter(t.Context(), root, "", true)
		a, b := historyFixture(t, 1), historyFixture(t, 2)
		a.Start = time.Date(2025, 3, 1, 1, 1, 0, 0, time.UTC).UnixMilli()
		b.Start = time.Date(2026, 3, 1, 1, 1, 0, 0, time.UTC).UnixMilli()
		if _, err := testHistory(t, dir).merge(t.Context(), []game{a, b}, nil); err != nil {
			t.Fatal(err)
		}
		p := waitJob(t, h, "refresh", centerRequest{}).Profiles[0]
		if h.start("open", centerRequest{Profile: p.ID, Year: 1999}) || h.start("open", centerRequest{Profile: "..", Year: 2026}) {
			t.Fatal("invalid report request")
		}
		var opened string
		h.open = func(string) error { t.Error("opened a report externally"); return nil }
		open := func(year int) string {
			t.Helper()
			s := waitJob(t, h, "open", centerRequest{Profile: p.ID, Year: year})
			opened = viewedFile(t, h, s)
			if s.Job.Output == "" || filepath.Base(opened) != annual.ReportFilename(year, true) {
				t.Fatal("wrong report", s.Job)
			}
			return filepath.Dir(opened)
		}
		folder := open(2025)
		if folder != open(2026) {
			t.Fatal("rebuilt unchanged siblings")
		}
		if err := os.WriteFile(opened, []byte("edited"), 0600); err != nil {
			t.Fatal(err)
		}
		if folder == open(2025) {
			t.Fatal("reused a modified sibling")
		}
		html, err := os.ReadFile(opened)
		if err != nil || !bytes.Contains(html, []byte("<title>LOLReport</title>")) || !bytes.Contains(html, []byte("LOLReport</button>")) {
			t.Fatal("new branding absent", err)
		}
	})
	t.Run("ARAM-218 session boundary rejects foreign requests and arbitrary paths", func(t *testing.T) {
		h := newCenter(t.Context(), t.TempDir(), "", true)
		s := &centerServer{hub: h, host: "127.0.0.1:19000", token: "test-token"}
		send := func(route, host, origin, auth, body string) int {
			r := httptest.NewRequest("POST", "http://"+host+route, strings.NewReader(body))
			r.Header.Set("Authorization", "Bearer "+auth)
			r.Header.Set("Origin", origin)
			w := httptest.NewRecorder()
			s.ServeHTTP(w, r)
			return w.Code
		}
		good := "http://" + s.host
		if send("/state", s.host, good, s.token, "{}") != 200 || send("/state", "example.org", good, s.token, "{}") != 403 ||
			send("/scan", s.host, good, "", "{}") != 403 || send("/open", s.host, "null", s.token, "{}") != 403 ||
			send("/model", s.host, good, s.token, `{"File":"../x"}`) != 400 || send("/open", s.host, good, s.token, `{}{}`) != 400 ||
			send("/scan", s.host, good, s.token, "{}") != 409 || send("/model", s.host, good, s.token, `{"Hero":126}`) != 204 {
			t.Fatal("session boundary failed")
		}
		for _, path := range []string{"/", "/style.css", "/stage.js", "/app.js", "/art/126", "/portrait/126", "/opening.webp", "/poro.webp", "/outfit.woff2", "/private-cache/history.sqlite", "/state"} {
			w := httptest.NewRecorder()
			s.ServeHTTP(w, httptest.NewRequest("GET", good+path, nil))
			private := path == "/state" || strings.Contains(path, "private-cache")
			if (private && w.Code != 404) || (!private && (w.Code != 200 || w.Body.Len() == 0)) || w.Header().Get("Cache-Control") != "no-store" || bytes.Contains(w.Body.Bytes(), []byte(s.token)) {
				t.Fatal("invalid public asset", path, w.Code)
			}
		}
	})
}
