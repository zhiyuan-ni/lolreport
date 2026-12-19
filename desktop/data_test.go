package desktop

import (
	"aramreport/probe/annual"
	"archive/zip"
	"bytes"
	"encoding/json"
	"errors"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func dataWorkspace(t *testing.T, games ...game) (*reportCenter, *historyDB, string, string) {
	t.Helper()
	root, dir := historyWorkspace(t)
	db := testHistory(t, dir)
	if _, err := db.merge(t.Context(), games, nil); err != nil {
		t.Fatal(err)
	}
	h := newCenter(t.Context(), root, "", true)
	s := waitJob(t, h, "refresh", centerRequest{})
	return h, db, s.Profiles[0].ID, dir
}

func dataExport(t *testing.T, root string, games ...game) string {
	t.Helper()
	r := newReport("EUW1")
	r.games = games
	for _, g := range games {
		r.add(g, true, false)
	}
	dir, err := r.save(root)
	if err != nil {
		t.Fatal(err)
	}
	return dir
}

func preview(t *testing.T, h *reportCenter, q centerRequest) (*dataPreview, centerRequest) {
	t.Helper()
	s := waitJob(t, h, "preview", q)
	v := s.Job.Preview
	if v == nil || s.Job.Status != "done" || v.Proof == "" {
		t.Fatal("preview not available", s.Job)
	}
	return v, centerRequest{Profile: v.Profile, Proof: v.Proof}
}

func backupBytes(t *testing.T, b backupData) []byte {
	t.Helper()
	var buf bytes.Buffer
	if err := encodeBackup(&buf, b); err != nil {
		t.Fatal(err)
	}
	return buf.Bytes()
}

func TestDataManagement(t *testing.T) {
	t.Run("ARAM-220 inventory covers the entire profile and excludes legacy custom counts", func(t *testing.T) {
		a, b := historyFixture(t, 1), historyFixture(t, 2)
		a.Start = time.Date(2024, 12, 31, 23, 30, 0, 0, time.UTC).UnixMilli()
		b.Start = time.Date(2026, 1, 1, 12, 0, 0, 0, time.UTC).UnixMilli()
		h, _, id, dir := dataWorkspace(t, a, b)
		if err := saveDetail(dir, a); err != nil {
			t.Fatal(err)
		}
		folder := dataExport(t, h.root, a, b)
		summary := filepath.Join(folder, "summary.json")
		if e := os.WriteFile(summary, []byte(`{"Region":"EUW1","Matches":27,"Modes":{"custom":25}}`), 0600); e != nil {
			t.Fatal(e)
		}
		s := waitJob(t, h, "library", centerRequest{Profile: id})
		inv := s.Library
		if inv == nil || inv.Matches != 2 || inv.First != "2025-01-01" || inv.Last != "2026-01-01" || inv.Files != 1 || inv.Database <= 0 || inv.Duplicates != 1 || inv.Details != inv.Reclaimable || len(inv.Exports) != 1 || inv.Exports[0].Matches != 2 {
			t.Fatal(inv)
		}
		raw, _ := json.Marshal(s)
		for _, private := range []string{h.root, filepath.Base(dir), filepath.Base(folder), "Players", "private-identifier", "history.sqlite"} {
			if bytes.Contains(raw, []byte(private)) {
				t.Fatal("private fields exposed")
			}
		}
		if h.start("library", centerRequest{Profile: "unknown"}) || h.start("backup", centerRequest{}) {
			t.Fatal("invalid selection accepted")
		}
	})
	t.Run("ARAM-221 verified imports enrich gaps, preserve zeros and reject stale confirmations", func(t *testing.T) {
		a, b := historyFixture(t, 1), historyFixture(t, 2)
		a.Personal.Kills = 0
		a.Personal.Damage = -1
		h, db, id, _ := dataWorkspace(t, a)
		a.Personal.Kills = 50
		a.Personal.Damage = 99
		a.SummaryData = &summaryData{GameStartTimestamp: a.Start + 200, Challenges: map[string]json.Number{"damagePerMinute": "45.25"}}
		folder := dataExport(t, h.root, a, b)
		q := centerRequest{Kind: "import", Profile: id, Source: sourceID(filepath.Base(folder))}
		v, confirm := preview(t, h, q)
		if v.Added != 1 || v.Updated != 1 || v.Total != 2 || h.start("apply", centerRequest{Profile: id, Proof: "guess"}) {
			t.Fatal("unexpected preview", v)
		}
		set, _ := db.read(t.Context(), 0)
		if len(set.games) != 1 || set.games[1].Personal.Damage != -1 {
			t.Fatal("preview mutated data")
		}
		meta := filepath.Join(folder, "summary.json")
		raw, _ := os.ReadFile(meta)
		if err := os.WriteFile(meta, append(raw, ' '), 0600); err != nil {
			t.Fatal(err)
		}
		if waitJob(t, h, "apply", confirm).Job.Problem != "stale" || h.start("apply", confirm) {
			t.Fatal("changed input or replay accepted")
		}
		_, confirm = preview(t, h, q)
		if _, e := db.merge(t.Context(), []game{historyFixture(t, 3)}, nil); e != nil {
			t.Fatal(e)
		}
		if waitJob(t, h, "apply", confirm).Job.Problem != "stale" {
			t.Fatal("changed history accepted")
		}
		_, confirm = preview(t, h, q)
		s := waitJob(t, h, "apply", confirm)
		if s.Job.Status != "done" || s.Job.Added != 1 || s.Job.Updated != 1 || s.Library.Matches != 3 || h.start("apply", confirm) {
			t.Fatal(s.Job)
		}
		set, err := db.read(t.Context(), 0)
		g := set.games[1]
		if err != nil || len(set.games) != 3 || g.Personal.Kills != 0 || g.Personal.Damage != 99 || g.SummaryData.Challenges["damagePerMinute"] != "45.25" {
			t.Fatal("bad enrichment", err)
		}
		v, _ = preview(t, h, q)
		if v.Unchanged != 2 || v.Updated != 0 || v.Added != 0 {
			t.Fatal(v)
		}
		for _, games := range [][]game{{historyFixture(t, 4)}, {historyFixture(t, 1), historyFixture(t, 2)}} {
			games[0].Players[0].Champion += 1
			q.Source = sourceID(filepath.Base(dataExport(t, h.root, games...)))
			if waitJob(t, h, "preview", q).Job.Problem != "mismatch" {
				t.Fatal("unlinked or conflicting records accepted")
			}
		}
	})
	t.Run("ARAM-222 one backup restores verified social data and all years on an empty installation", func(t *testing.T) {
		ctx := t.Context()
		a, b := historyFixture(t, 1), historyFixture(t, 2)
		a.Start = time.Date(2023, 1, 10, 12, 0, 0, 0, time.UTC).UnixMilli()
		b.Start = time.Date(2024, 5, 11, 12, 0, 0, 0, time.UTC).UnixMilli()
		h, db, id, dir := dataWorkspace(t, a, b)
		if _, err := db.merge(ctx, nil, map[int64]bool{7: true}); err != nil {
			t.Fatal(err)
		}
		r := newReport("EUW1")
		r.snapshot = &annual.SocialSnapshot{Names: []annual.Contact{{Name: "Private ally", Friend: true}}, Matches: map[int64]annual.Roster{1: {Allies: []int{0}, Enemies: []int{}}}}
		folder, err := r.save(h.root)
		if err != nil || db.remember(ctx, h.root, folder) != nil {
			t.Fatal("failed to attach snapshot", err)
		}
		s := waitJob(t, h, "backup", centerRequest{Profile: id})
		if s.Job.Status != "done" || s.Job.Bytes == 0 || s.Job.Matches != 2 || len(s.Library.Backups) != 1 {
			t.Fatal(s.Job)
		}
		if raw, _ := json.Marshal(s); bytes.Contains(raw, []byte("Private ally")) || bytes.Contains(raw, []byte(filepath.Base(dir))) {
			t.Fatal("backup leaked to API")
		}
		source := s.Library.Backups[0].ID
		files, err := localInput(h.root, "restore", source, centerProfile{})
		if err != nil {
			t.Fatal(err)
		}
		fresh := newCenter(ctx, t.TempDir(), "", true)
		v, confirm := preview(t, fresh, centerRequest{Kind: "restore", files: files})
		if !v.NewProfile || v.Added != 2 || !v.Social || v.Profile != id {
			t.Fatal(v)
		}
		if _, err = os.Stat(filepath.Join(fresh.root, "private-cache")); !os.IsNotExist(err) {
			t.Fatal("preview created a profile")
		}
		result := waitJob(t, fresh, "apply", confirm)
		if result.Job.Status != "done" || len(result.Profiles) != 1 || len(result.Profiles[0].Years) != 2 || result.Library.Matches != 2 {
			t.Fatal(result.Job)
		}
		restored, err := loadHistory(ctx, fresh.root, "", "")
		if err != nil {
			t.Fatal(err)
		}
		defer restored.Close()
		set, err := restored.read(ctx, 0)
		if err != nil || !set.excluded[7] || len(set.games) != 2 {
			t.Fatal("missing history", err)
		}
		rep, err := restored.report(ctx, fresh.root, 0)
		if err != nil || rep.snapshot == nil || rep.snapshot.Names[0].Name != "Private ally" {
			t.Fatal("missing verified social snapshot", err)
		}
		if _, err = db.merge(ctx, []game{historyFixture(t, 3)}, nil); err != nil {
			t.Fatal(err)
		}
		v, confirm = preview(t, h, centerRequest{Kind: "restore", Profile: id, Source: source})
		if v.Total != 3 || v.Unchanged != 2 || v.Social {
			t.Fatal("newer data lost", v)
		}
		if s := waitJob(t, h, "apply", confirm); s.Job.Status != "done" || s.Library.Matches != 3 {
			t.Fatal(s.Job)
		}
	})

	t.Run("ARAM-222 restore missing database alongside a newer cache and reject stranded journals", func(t *testing.T) {
		root, dir := historyWorkspace(t)
		h := newCenter(t.Context(), root, "", true)
		a, b := historyFixture(t, 1), historyFixture(t, 2)
		if err := saveDetail(dir, a); err != nil {
			t.Fatal(err)
		}
		key := filepath.Base(dir)
		q := centerRequest{Kind: "restore", files: inputFiles{"backup.zip": backupBytes(t, backupData{Version: 1, Region: "EUW1", Profile: key, Games: []game{a}})}}
		v, confirm := preview(t, h, q)
		if !v.NewProfile || v.Unchanged != 1 || v.Added != 0 {
			t.Fatal(v)
		}
		if err := saveDetail(dir, b); err != nil {
			t.Fatal(err)
		}
		if s := waitJob(t, h, "apply", confirm); s.Job.Problem != "stale" {
			t.Fatal("cache changed after preview", s.Job)
		}
		v, confirm = preview(t, h, q)
		if v.Total != 2 {
			t.Fatal("unique local record was missed", v)
		}
		s := waitJob(t, h, "apply", confirm)
		if s.Job.Status != "done" || s.Library.Matches != 2 || s.Library.Files != 2 {
			t.Fatal(s.Job)
		}
		other, dst := historyWorkspace(t)
		journal := filepath.Join(dst, historyFile+"-wal")
		if err := os.WriteFile(journal, []byte("preserve"), 0600); err != nil {
			t.Fatal(err)
		}
		s = waitJob(t, newCenter(t.Context(), other, "", true), "preview", q)
		if s.Job.Problem != "archive" {
			t.Fatal("accepted a stranded journal")
		}
		if raw, _ := os.ReadFile(journal); string(raw) != "preserve" {
			t.Fatal("changed the journal")
		}
	})
	t.Run("ARAM-223 reject corrupt or foreign backups and preserve an unreadable archive", func(t *testing.T) {
		ctx := t.Context()
		a := historyFixture(t, 1)
		h, db, id, dir := dataWorkspace(t, a)
		base := backupData{Version: 1, Region: "EUW1", Profile: filepath.Base(dir), Games: []game{a}}
		custom := a
		custom.Queue = 0
		for _, modify := range []func(*backupData){
			func(b *backupData) { b.Version++ },
			func(b *backupData) { b.Profile = "../bad" },
			func(b *backupData) { b.Games = []game{a, a} },
			func(b *backupData) { b.Games = []game{custom} },
			func(b *backupData) { b.Excluded = []int64{a.ID} },
			func(b *backupData) {
				b.Social = &annual.SocialSnapshot{Matches: map[int64]annual.Roster{1: {Enemies: []int{6}}}}
			},
		} {
			b := base
			modify(&b)
			if _, _, err := decodeBackup(ctx, backupBytes(t, b)); err == nil {
				t.Fatal("invalid backup accepted")
			}
		}
		var altered bytes.Buffer
		z := zip.NewWriter(&altered)
		for _, name := range []string{"history.json", "SHA256.txt"} {
			w, err := z.Create(name)
			if err != nil {
				t.Fatal(err)
			}
			if name == "history.json" {
				json.NewEncoder(w).Encode(base)
			} else {
				w.Write(bytes.Repeat([]byte("0"), 64))
			}
		}
		if z.Close() != nil {
			t.Fatal("zip failed")
		}
		if _, _, err := decodeBackup(ctx, altered.Bytes()); err == nil {
			t.Fatal("bad digest accepted")
		}
		other := base
		other.Profile = strings.Repeat("a", 24)
		q := centerRequest{Profile: id, Kind: "restore", files: inputFiles{"backup.zip": backupBytes(t, other)}}
		if waitJob(t, h, "preview", q).Job.Problem != "mismatch" {
			t.Fatal("other profile accepted")
		}
		q.files["backup.zip"] = backupBytes(t, base)
		if _, err := db.Exec("PRAGMA user_version=999"); err != nil {
			t.Fatal(err)
		}
		db.Close()
		file := filepath.Join(dir, historyFile)
		before, _ := os.ReadFile(file)
		if waitJob(t, h, "preview", q).Job.Problem != "archive" {
			t.Fatal("unreadable database accepted")
		}
		if after, _ := os.ReadFile(file); !bytes.Equal(before, after) {
			t.Fatal("unreadable archive changed")
		}
	})
	t.Run("ARAM-224 only exact archived detail copies are removed and scans still reuse SQLite", func(t *testing.T) {
		a, b, c, d := historyFixture(t, 1), historyFixture(t, 2), historyFixture(t, 3), historyFixture(t, 4)
		extra := b
		extra.SummaryData = &summaryData{GameStartTimestamp: b.Start, Challenges: map[string]json.Number{"snowballsHit": "2"}}
		h, db, id, dir := dataWorkspace(t, a, extra, c)
		c.Personal.Kills = 101
		for _, g := range []game{a, b, c, d} {
			if e := saveDetail(dir, g); e != nil {
				t.Fatal(e)
			}
		}
		for _, name := range []string{"5.json", "01.json", "rival-index.json", "private.bin"} {
			if e := os.WriteFile(filepath.Join(dir, name), []byte("preserve"), 0600); e != nil {
				t.Fatal(e)
			}
		}
		q := centerRequest{Kind: "clean", Profile: id}
		v, confirm := preview(t, h, q)
		if v.Files != 2 || v.Bytes <= 0 {
			t.Fatal(v)
		}
		if err := os.WriteFile(filepath.Join(dir, "1.json"), []byte("changed"), 0600); err != nil {
			t.Fatal(err)
		}
		if waitJob(t, h, "apply", confirm).Job.Problem != "stale" {
			t.Fatal("stale plan used")
		}
		if _, err := os.Stat(filepath.Join(dir, "2.json")); err != nil {
			t.Fatal("partial cleanup on stale plan")
		}
		if e := saveDetail(dir, a); e != nil {
			t.Fatal(e)
		}
		v, confirm = preview(t, h, q)
		s := waitJob(t, h, "apply", confirm)
		if s.Job.Status != "done" || s.Job.Files != 2 || s.Job.Bytes != v.Bytes || s.Library.Matches != 3 || s.Library.Duplicates != 0 {
			t.Fatal(s.Job)
		}
		for _, name := range []string{"3.json", "4.json", "5.json", "01.json", "rival-index.json", "private.bin", historyFile} {
			if _, err := os.Stat(filepath.Join(dir, name)); err != nil {
				t.Fatal(name, err)
			}
		}
		set, err := db.read(t.Context(), 0)
		if err != nil {
			t.Fatal(err)
		}
		r := newReport("EUW1")
		r.library = &set
		for _, i := range []int64{1, 2} {
			if _, err := os.Stat(filepath.Join(dir, slot(i)+".json")); !errors.Is(err, os.ErrNotExist) {
				t.Fatal("duplicate retained")
			}
			if _, ok := r.detail(dir, i); !ok {
				t.Fatal("scan needs a new request")
			}
		}
	})
	t.Run("ARAM-225 uploads accept only bounded export inputs in an authenticated session", func(t *testing.T) {
		h, _, id, _ := dataWorkspace(t, historyFixture(t, 1))
		server := &centerServer{hub: h, host: "127.0.0.1:19000", token: "local"}
		request := func(token string, fields []string) int {
			var buf bytes.Buffer
			writer := multipart.NewWriter(&buf)
			writer.WriteField("profile", id)
			for _, name := range fields {
				part, err := writer.CreateFormFile(name, "../../untrusted")
				if err != nil {
					t.Fatal(err)
				}
				part.Write([]byte("invalid"))
			}
			writer.Close()
			url := "http://" + server.host
			req := httptest.NewRequest(http.MethodPost, url+"/preview", &buf)
			req.Header.Set("Content-Type", writer.FormDataContentType())
			req.Header.Set("Origin", url)
			req.Header.Set("Authorization", "Bearer "+token)
			w := httptest.NewRecorder()
			server.ServeHTTP(w, req)
			h.workers.Wait()
			return w.Code
		}
		if request("foreign", []string{"backup.zip"}) != 403 || request("local", []string{"../history.sqlite"}) != 400 ||
			request("local", []string{"summary.json"}) != 400 || request("local", []string{"backup.zip", "backup.zip"}) != 400 ||
			request("local", []string{"backup.zip"}) != 200 || h.snapshot().Job.Problem != "backup" {
			t.Fatal("upload bounds failed")
		}
		if h.start("apply", centerRequest{Profile: id}) || h.start("preview", centerRequest{Profile: id, Kind: "import"}) {
			t.Fatal("unconfirmed change")
		}
		_, confirm := preview(t, h, centerRequest{Profile: id, Kind: "clean"})
		raw, _ := json.Marshal(confirm)
		r := httptest.NewRequest("POST", "http://"+server.host+"/discard", bytes.NewReader(raw))
		r.Header.Set("Authorization", "Bearer local")
		r.Header.Set("Origin", "http://"+server.host)
		response := httptest.NewRecorder()
		server.ServeHTTP(response, r)
		if response.Code != http.StatusNoContent || h.snapshot().Job.Preview != nil || h.start("apply", confirm) {
			t.Fatal("canceled confirmation remained active")
		}
		if _, err := localInput(h.root, "restore", "../file", centerProfile{}); err == nil {
			t.Fatal("path accepted")
		}
		for _, path := range []string{"/data.js", "/data.css", "/backups/private.zip", "/reports/export/summary.json"} {
			w := httptest.NewRecorder()
			server.ServeHTTP(w, httptest.NewRequest("GET", "http://"+server.host+path, nil))
			if strings.Contains(path, "/data.") != (w.Code == 200) {
				t.Fatal("invalid public asset", path)
			}
		}
	})
}
