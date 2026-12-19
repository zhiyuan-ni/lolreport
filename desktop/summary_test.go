package desktop

import (
	"encoding/csv"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"testing"
)

func summaryFixture(id int) object {
	m := modeGame(id, 2400, make([]int, 10)...)
	m["gameStartTimestamp"] = int64(1768241020000 + id)
	m["platformId"] = "EUW1"
	for i, v := range m["participants"].([]any) {
		row := obj(v)
		row["puuid"] = obj(obj(m["participantIdentities"].([]any)[i])["player"])["puuid"]
		row["riotIdGameName"] = "NameFromSummary"
		for k, n := range obj(row["stats"]) {
			row[k] = n
		}
		delete(row, "stats")
		for j := 1; j <= 6; j++ {
			row[fmt.Sprint("item", j)] = 0
			row[fmt.Sprint("playerAugment", j)] = j
		}
		row["challenges"] = object{"snowballsHit": i, "skillshotsHit": 7 + i, "effectiveHealAndShielding": 1.25, "soloKills": -1, "extra": "private-extra"}
	}
	delete(m, "participantIdentities")
	return object{"metadata": object{"match_id": fmt.Sprintf("EUW1_%d", id)}, "json": m}
}

func summaryClient(t *testing.T, ids *[]int, local http.HandlerFunc, summary http.HandlerFunc) *client {
	t.Helper()
	c := mock(t, func(w http.ResponseWriter, q *http.Request) {
		if strings.HasSuffix(q.URL.Path, "/matches") {
			fmt.Fprint(w, `{"games":[]}`)
			return
		}
		if local == nil {
			t.Fatal("unexpected LCU detail")
		}
		local(w, q)
	})
	c.europe.Transport = handler(func(q *http.Request) *http.Response {
		if q.URL.Host != defaultEU || q.Method != "GET" || !strings.HasPrefix(q.Header.Get("Authorization"), "Bearer ") {
			t.Fatal("unexpected destination")
		}
		w := httptest.NewRecorder()
		if strings.HasSuffix(q.URL.Path, "/SUMMARY") {
			summary(w, q)
		} else {
			var rows []string
			for _, id := range *ids {
				rows = append(rows, fmt.Sprintf("EUW1_%d", id))
			}
			if q.URL.Query().Get("count") == "1" {
				rows = rows[:1]
			}
			json.NewEncoder(w).Encode(rows)
		}
		return w.Result()
	})
	return c
}

func TestSummaryCollection(t *testing.T) {
	t.Run("ARAM-107 account switch before SUMMARY halts the scan", func(t *testing.T) {
		ids := []int{1, 2}
		c := summaryClient(t, &ids, nil, func(w http.ResponseWriter, q *http.Request) { t.Fatal("request after account switch") })
		r := newReport(c.platform)
		w := r.list(t.Context(), c, true)
		checks := 0
		c.local.Transport = handler(func(q *http.Request) *http.Response {
			checks++
			res := httptest.NewRecorder()
			if checks == 1 {
				fmt.Fprint(res, `{"puuid":"private-identifier"}`)
			} else {
				fmt.Fprint(res, `{"puuid":"other"}`)
			}
			return res.Result()
		})
		r.details(t.Context(), c, false, t.TempDir(), w)
		if r.Stop != "the signed-in account changed" || r.Pending != 2 || r.Checked != 0 {
			t.Fatal(r.summary)
		}
	})
	t.Run("ARAM-108 restore only matching private rival snapshots", func(t *testing.T) {
		root := t.TempDir()
		profile := filepath.Join(root, "private-cache", "profile")
		dir := filepath.Join(root, "reports", "20261216-120000.000-EUW1")
		for _, p := range []string{profile, dir} {
			if e := os.MkdirAll(p, 0700); e != nil {
				t.Fatal(e)
			}
		}
		s := &socialRoster{profileDir: profile, names: map[string]string{}, friends: map[string]string{}}
		var games []game
		for i := 1; i <= 2; i++ {
			m := testRosterGame(int64(i))
			g, e := analyze(m, int64(i), "EUW1", "private-identifier")
			if e != nil || !s.attach(&g, m, "private-identifier") {
				t.Fatal("roster")
			}
			games = append(games, g)
		}
		if e := s.save(dir, games); e != nil {
			t.Fatal(e)
		}
		b, e := os.ReadFile(filepath.Join(profile, "rival-index.json"))
		if e != nil || strings.Contains(string(b), "Name") || strings.Contains(string(b), "account-test") {
			t.Fatal("unsafe rival index")
		}
		link := games[0].Players[5].Link
		s.names = map[string]string{}
		s.restoreRivals(root)
		if s.names[link] != "MatchName" {
			t.Fatal("missing cached rival")
		}
		s.names = map[string]string{link: "Newer"}
		s.restoreRivals(root)
		if s.names[link] != "Newer" {
			t.Fatal("stale name replaced a fresh name")
		}
		s.names = map[string]string{}
		if e := os.WriteFile(filepath.Join(dir, "social.json"), []byte("{}"), 0600); e != nil {
			t.Fatal(e)
		}
		s.restoreRivals(root)
		if len(s.names) != 0 {
			t.Fatal("changed snapshot accepted")
		}
	})
	t.Run("ARAM-103 ARAM-104 ARAM-105 cold batches, owner fields, warm cache and single miss", func(t *testing.T) {
		ids := []int{}
		for i := 1; i <= 42; i++ {
			ids = append(ids, i)
		}
		calls := 0
		c := summaryClient(t, &ids, nil, func(w http.ResponseWriter, q *http.Request) {
			calls++
			if q.URL.Path == "/match-history-query/v1/products/lol/EUW1_43/SUMMARY" {
				json.NewEncoder(w).Encode(summaryFixture(43))
				return
			}
			off, _ := strconv.Atoi(q.URL.Query().Get("startIndex"))
			n, _ := strconv.Atoi(q.URL.Query().Get("count"))
			if off != 0 && off != 40 || n != min(40, 42-off) || !strings.HasSuffix(q.URL.Path, "/private-identifier/SUMMARY") {
				t.Fatal("bad batch", off, n)
			}
			rows := []any{}
			for i := off + n; i > off; i-- {
				rows = append(rows, summaryFixture(i))
			}
			json.NewEncoder(w).Encode(object{"games": rows})
		})
		root := t.TempDir()
		for run := range 3 {
			if run == 2 {
				ids = append(ids, 43)
			}
			r := newReport(c.platform)
			r.social = &socialRoster{friends: map[string]string{}, names: map[string]string{}}
			r.scan(t.Context(), c, "deep", false, root)
			if calls != []int{2, 2, 3}[run] || r.CacheHits != []int{0, 42, 42}[run] || r.Matches != len(ids) || r.Collection.SummaryMatches != len(ids)-r.CacheHits || r.Failed != 0 {
				t.Fatal(run, calls, r.summary)
			}
			g := r.games[0]
			if g.Start != 1768241000001 || g.SummaryData.GameStartTimestamp != 1768241020001 || !linkedRoster(g) || g.Players[0].Augments[5] != 6 {
				t.Fatal("summary projection failed")
			}
			if run != 0 {
				continue
			}
			if len(r.social.names) == 0 {
				t.Fatal("missing opponent names")
			}
			dir, err := r.save(root)
			if err != nil {
				t.Fatal(err)
			}
			b, err := os.ReadFile(filepath.Join(dir, "challenges.csv"))
			if err != nil {
				t.Fatal(err)
			}
			rows, err := csv.NewReader(strings.NewReader(string(b))).ReadAll()
			if err != nil || len(rows) != 43 || rows[1][4] != "0" || rows[1][5] != "" || rows[1][6] != "7" || rows[1][9] != "1.25" || rows[1][13] != "" {
				t.Fatal("challenge ownership or missing values")
			}
			cache, err := os.ReadFile(filepath.Join(cacheDir(root, c), "1.json"))
			if err != nil {
				t.Fatal(err)
			}
			for _, secret := range []string{"private-identifier", "NameFromSummary", "private-extra", "test-session", "account-test-"} {
				if strings.Contains(string(cache)+string(b)+r.text(), secret) {
					t.Fatal("unexpected private field")
				}
			}
		}
	})
	t.Run("ARAM-104 mismatched, duplicate, foreign, truncated and incomplete summaries use LCU", func(t *testing.T) {
		ids := []int{1, 2, 3, 4, 5, 6, 7, 8, 9, 10}
		c := summaryClient(t, &ids, func(w http.ResponseWriter, q *http.Request) {
			n, _ := strconv.Atoi(filepath.Base(q.URL.Path))
			if n == 1 || n == 9 {
				t.Fatal("unnecessary fallback")
			}
			json.NewEncoder(w).Encode(modeGame(n, 2400, make([]int, 10)...))
		}, func(w http.ResponseWriter, q *http.Request) {
			rows := []object{}
			for i := 1; i <= 9; i++ {
				rows = append(rows, summaryFixture(i))
			}
			rows[2] = rows[1]
			obj(rows[3]["metadata"])["match_id"] = "EUW1_55"
			obj(rows[4]["json"])["platformId"] = "EUN1"
			obj(obj(rows[5]["json"])["participants"].([]any)[0])["puuid"] = "not-the-owner"
			delete(obj(obj(rows[6]["json"])["participants"].([]any)[0]), "item5")
			rows[7] = summaryFixture(999)
			obj(rows[8]["json"])["isCustomGame"] = true
			json.NewEncoder(w).Encode(object{"games": rows})
		})
		r := newReport(c.platform)
		r.scan(t.Context(), c, "deep", false, t.TempDir())
		if r.Matches != 9 || r.Collection.Fallbacks != 8 || r.Collection.SummaryMatches != 1 || r.UniqueIDs != 9 || r.SGP.UniqueIDs != 9 {
			t.Fatal(r.summary)
		}
	})
	t.Run("ARAM-106 archive only verified same-profile records and upgrade a legacy match", func(t *testing.T) {
		ids := []int{1, 2}
		c := summaryClient(t, &ids, nil, func(w http.ResponseWriter, q *http.Request) {
			if strings.HasSuffix(q.URL.Path, "/EUW1_2/SUMMARY") {
				json.NewEncoder(w).Encode(summaryFixture(2))
				return
			}
			json.NewEncoder(w).Encode(object{"games": []object{summaryFixture(1), summaryFixture(2)}})
		})
		root := t.TempDir()
		r := newReport(c.platform)
		r.scan(t.Context(), c, "deep", false, root)
		dir := cacheDir(root, c)
		g, ok := readDetail(dir, 2)
		if !ok {
			t.Fatal("cache missing")
		}
		g.SummaryData = nil
		if e := saveDetail(dir, g); e != nil {
			t.Fatal(e)
		}
		g.ID = 3
		g.Queue = 3270
		if e := saveDetail(dir, g); e != nil {
			t.Fatal(e)
		}
		g.ID = 4
		g.Queue = 2400
		g.Players = nil
		if e := saveDetail(dir, g); e != nil {
			t.Fatal(e)
		}
		ids = []int{1}
		for i := range 2 {
			r = newReport(c.platform)
			r.scan(t.Context(), c, "deep", false, root)
			if r.Collection.Archived != 1 || r.Collection.SingleRequests != 1-i || r.Collection.ArchiveUpgrades != 1-i || r.Matches != 2 || r.SGP.UniqueIDs != 1 || r.SGPExtraMayhem != 1 || r.Pending != 0 || r.UniqueIDs != 2 {
				t.Fatal(r.summary)
			}
		}
	})
	t.Run("ARAM-107 one retry on the same resource with a changed session", func(t *testing.T) {
		ids := []int{1, 2}
		calls := 0
		c := summaryClient(t, &ids, nil, func(w http.ResponseWriter, q *http.Request) {
			calls++
			if calls == 1 {
				w.WriteHeader(401)
				return
			}
			if q.Header.Get("Authorization") != "Bearer updated" || q.URL.RawQuery != "startIndex=0&count=2&tagsQueryType=AND" {
				t.Fatal("bad retry")
			}
			json.NewEncoder(w).Encode(object{"games": []object{summaryFixture(1), summaryFixture(2)}})
		})
		reads := mockSessions(c, "initial", "updated")
		r := newReport(c.platform)
		r.scan(t.Context(), c, "deep", false, t.TempDir())
		if calls != 2 || *reads != 2 || r.Matches != 2 || r.SGPDiagnostics.SessionRecheck != "changed" {
			t.Fatal(r.summary)
		}
	})
	t.Run("ARAM-107 explicit denial disables all further SGP requests", func(t *testing.T) {
		ids := []int{}
		for n := 1; n <= 41; n++ {
			ids = append(ids, n)
		}
		calls := 0
		c := summaryClient(t, &ids, func(w http.ResponseWriter, q *http.Request) {
			n, _ := strconv.Atoi(filepath.Base(q.URL.Path))
			json.NewEncoder(w).Encode(modeGame(n, 400, 0, 0))
		}, func(w http.ResponseWriter, q *http.Request) {
			calls++
			w.WriteHeader(403)
			fmt.Fprint(w, "access denied")
		})
		r := newReport(c.platform)
		r.scan(t.Context(), c, "deep", false, t.TempDir())
		if calls != 1 || r.Collection.Fallbacks != 41 || r.Matches != 41 || r.Collection.SummaryStop != "HTTP 403" {
			t.Fatal(r.summary)
		}
	})
}
