package desktop

import (
	"aramreport/probe/annual"
	"bytes"
	"encoding/json"
	"os"
	"path/filepath"
	"testing"
	"time"
)

func TestReportBuilder(t *testing.T) {
	t.Run("ARAM-230 preview counts only eligible matches with known results", func(t *testing.T) {
		a, b, c, d := historyFixture(t, 1), historyFixture(t, 2), historyFixture(t, 3), historyFixture(t, 4)
		a.Personal.Won = 1
		b.Personal.Won = -1
		c.Queue, c.Personal.Won = 450, 0
		d.Queue = 0
		years := centerYears([]game{a, b, c, d})
		if len(years) != 1 || len(years[0].Modes) != 2 || years[0].Matches != 3 {
			t.Fatal("unexpected year scope")
		}
		m, n := years[0].Modes[0], years[0].Modes[1]
		if m.Key != "ranked" || m.Matches != 2 || m.Known != 1 || m.Wins != 1 || m.Hero != int(ownerRow(a).Champion) ||
			n.Key != "aram" || n.Known != 1 || n.Wins != 0 {
			t.Fatal("incorrect mode preview", m, n)
		}
	})
	t.Run("ARAM-231 restrict composition to the selected profile, year and available modes", func(t *testing.T) {
		a, b, c := historyFixture(t, 1), historyFixture(t, 2), historyFixture(t, 3)
		a.Start = time.Date(2026, 1, 1, 10, 26, 0, 0, time.UTC).UnixMilli()
		b.Start, b.Queue = a.Start+1000, 450
		c.Start = time.Date(2025, 2, 1, 15, 12, 0, 0, time.UTC).UnixMilli()
		h, db, id, dir := dataWorkspace(t, a, b, c)
		opts := annual.ReportOptions{Year: 2026, Modes: []string{"ranked"}, Privacy: "anonymous", Edition: "highlights", Language: "en"}
		for _, change := range []func(*centerRequest){
			func(q *centerRequest) { q.Profile = "other" }, func(q *centerRequest) { q.Options.Year = 1987 },
			func(q *centerRequest) { q.Options.Modes = []string{"arena"} }, func(q *centerRequest) { q.Options.Privacy = "bad" },
		} {
			q := centerRequest{Profile: id, Options: opts}
			change(&q)
			if h.start("compose", q) {
				t.Fatal("invalid request accepted")
			}
		}
		q := centerRequest{Profile: id, Options: opts}
		var opened string
		h.open = func(path string) error { opened = path; return nil }
		s := waitJob(t, h, "compose", q)
		file := viewedFile(t, h, s)
		if opened != "" || s.Job.Matches != 1 || s.Job.Year != 2026 || s.Job.Output == "" || filepath.Base(file) != "LOLReport-2026-ranked-highlights-anonymous.html" {
			t.Fatal(s.Job)
		}
		raw, _ := json.Marshal(s)
		if bytes.Contains(raw, []byte(filepath.Base(dir))) || bytes.Contains(raw, []byte("LOLReport-2026")) || bytes.Contains(raw, []byte("private-identifier")) {
			t.Fatal("private fields crossed the API")
		}
		if h.start("locate", centerRequest{Profile: id, Source: file}) || h.start("locate", centerRequest{Profile: "unknown", Source: s.Job.Output}) {
			t.Fatal("accepted a path or the wrong profile")
		}
		locate := centerRequest{Profile: id, Source: s.Job.Output}
		if waitJob(t, h, "locate", locate).Job.Status != "done" || opened != filepath.Dir(file) {
			t.Fatal("folder did not match generated file")
		}
		if err := os.WriteFile(file, []byte("edited"), 0600); err != nil {
			t.Fatal(err)
		}
		opened = ""
		if waitJob(t, h, "locate", locate).Job.Problem != "stale" || opened != "" {
			t.Fatal("stale output was trusted")
		}
		more := historyFixture(t, 10)
		more.Start = a.Start + 5000
		if _, err := db.merge(t.Context(), []game{more}, nil); err != nil {
			t.Fatal(err)
		}
		if waitJob(t, h, "compose", q).Job.Problem != "stale" || opened != "" {
			t.Fatal("selection changed during composition")
		}
		if s = waitJob(t, h, "refresh", centerRequest{}); s.Job.Status != "done" {
			t.Fatal(s.Job)
		}
		s = waitJob(t, h, "compose", q)
		if opened != "" || s.Job.Matches != 2 || filepath.Dir(viewedFile(t, h, s)) == filepath.Dir(file) {
			t.Fatal("wrong output after refresh", s.Job)
		}
		if b, _ := os.ReadFile(file); string(b) != "edited" {
			t.Fatal("overwrote a previous report")
		}
	})
}
