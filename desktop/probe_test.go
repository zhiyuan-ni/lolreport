package desktop

import (
	"context"
	"encoding/csv"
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

func TestConnection(t *testing.T) {
	t.Run("ARAM-01 lockfile and platform", func(t *testing.T) {
		dir := t.TempDir()
		if err := os.WriteFile(filepath.Join(dir, "lockfile"), []byte("LeagueClient:42:32123:local-pass:https"), 0600); err != nil {
			t.Fatal(err)
		}
		b, folder, e := lockFile(dir)
		if folder != dir {
			t.Fatal("wrong installation directory")
		}
		if e != nil {
			t.Fatal(e)
		}
		c, e := connect(b)
		if e != nil || c.base != "https://127.0.0.1:32123" {
			t.Fatal(e)
		}
		for _, invalid := range []string{"x:1:0:a:https", "x:1:443:a:http", "x:1:443@external:a:https"} {
			if _, e := connect([]byte(invalid)); e == nil {
				t.Fatal("bad lockfile accepted")
			}
		}
		if platform("EUNE") != "EUN1" || platform("NA1") != "" {
			t.Fatal("platform")
		}
		sv := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { t.Error("untrusted certificate accepted") }))
		defer sv.Close()
		c.base = sv.URL
		if e := c.account(t.Context()); e == nil {
			t.Fatal("certificate validation")
		}
	})
}

type handler func(*http.Request) *http.Response

func (f handler) RoundTrip(q *http.Request) (*http.Response, error) { return f(q), nil }
func mock(t *testing.T, local http.HandlerFunc) *client {
	t.Helper()
	c, e := connect([]byte("LeagueClient:42:32123:local-pass:https"))
	if e != nil {
		t.Fatal(e)
	}
	c.interval = 0
	c.local.Transport = handler(func(q *http.Request) *http.Response {
		user, pwd, ok := q.BasicAuth()
		if q.Method != "GET" || q.URL.Host != "127.0.0.1:32123" || !ok || user != "riot" || pwd != "local-pass" {
			t.Error("LCU destination or auth")
		}
		w := httptest.NewRecorder()
		switch q.URL.Path {
		case "/lol-summoner/v1/current-summoner":
			fmt.Fprint(w, `{"puuid":"private-identifier"}`)
		case "/riotclient/region-locale":
			fmt.Fprint(w, `{"region":"EUW"}`)
		case "/entitlements/v1/token":
			fmt.Fprint(w, `{"subject":"private-identifier","accessToken":"test-session","token":"unused-entitlement"}`)
		default:
			local(w, q)
		}
		return w.Result()
	})
	c.europe.Transport = handler(func(q *http.Request) *http.Response { t.Fatal("unexpected network call"); return nil })
	if e = c.init(t.Context()); e != nil {
		t.Fatal(e)
	}
	return c
}
func TestPaging(t *testing.T) {
	t.Run("ARAM-02 client repeats same 20 records", func(t *testing.T) {
		count := 0
		c := mock(t, func(w http.ResponseWriter, q *http.Request) {
			if q.URL.Query().Get("begIndex") != fmt.Sprint(count*20) {
				t.Error("offset")
			}
			count++
			rows := []object{}
			for i := 1; i <= 20; i++ {
				rows = append(rows, object{"gameId": i, "queueId": 2400})
			}
			json.NewEncoder(w).Encode(object{"games": object{"games": rows}})
		})
		r := newReport(c.platform)
		r.list(t.Context(), c, false)
		if count != 2 || r.UniqueIDs != 20 || r.LCU.Listed2400 != 20 || !strings.Contains(r.LCU.Stop, "repeated") {
			t.Fatal(r.LCU)
		}
	})
	t.Run("ARAM-03 refused session and redirects do not disclose secrets", func(t *testing.T) {
		for _, code := range []int{302, 403} {
			c := mock(t, nil)
			calls := 0
			c.europe.Transport = handler(func(q *http.Request) *http.Response {
				calls++
				w := httptest.NewRecorder()
				w.Header().Set("Location", "https://example.com")
				w.WriteHeader(code)
				fmt.Fprint(w, "private error")
				return w.Result()
			})
			r := newReport(c.platform)
			r.list(t.Context(), c, true)
			if calls != 1 || r.SGP.Stop != fmt.Sprintf("HTTP %d", code) {
				t.Fatal(calls, r.SGP)
			}
		}
	})
}
func fixture(id int) object {
	players := []object{}
	for i := 1; i <= 10; i++ {
		p := object{"participantId": i, "teamId": 100 + ((i-1)/5)*100, "championId": 22}
		stats := object{"item0": 3000, "item1": 0, "item6": 4444, "playerAugment1": 2129, "playerAugment6": 1238}
		if i%2 == 0 {
			p["stats"] = stats
		} else {
			for k, v := range stats {
				p[k] = v
			}
		}
		players = append(players, p)
	}
	return object{"queueId": 2400, "gameId": id, "gameCreation": 1700000000000 + 1000*id, "participants": players,
		"participantIdentities": []object{{"participantId": 1, "player": object{"puuid": "private-identifier", "gameName": "private-name"}}}}
}
func TestEndToEnd(t *testing.T) {
	t.Run("ARAM-03 ARAM-04 ARAM-05 ARAM-06 ARAM-07 deep history, coverage, resume and privacy", func(t *testing.T) {
		calls := 0
		c := mock(t, func(w http.ResponseWriter, q *http.Request) {
			switch {
			case strings.HasSuffix(q.URL.Path, "/matches"):
				fmt.Fprint(w, `{"games":[{"gameId":1,"queueId":2400},{"gameId":2,"queueId":3140}]}`)
			case strings.HasSuffix(q.URL.Path, "/games/1"):
				calls++
				json.NewEncoder(w).Encode(fixture(1))
			case strings.HasSuffix(q.URL.Path, "/games/101"):
				calls++
				json.NewEncoder(w).Encode(fixture(101))
			case strings.HasSuffix(q.URL.Path, "/games/75"):
				calls++
				w.WriteHeader(404)
			default:
				calls++
				json.NewEncoder(w).Encode(object{"gameId": filepath.Base(q.URL.Path), "queueId": 3140})
			}
		})
		c.europe.Transport = handler(func(q *http.Request) *http.Response {
			if q.URL.Host != "euc1-red.pp.sgp.pvp.net" || !strings.HasSuffix(q.URL.Path, "/player/private-identifier") || q.Header.Get("Authorization") != "Bearer test-session" || q.Method != "GET" {
				t.Error("SGP request")
			}
			var list []string
			switch q.URL.Query().Get("startIndex") {
			case "0":
				for i := 1; i <= 100; i++ {
					list = append(list, fmt.Sprintf("EUW1_%d", i))
				}
			case "100":
				list = []string{"EUW1_101", "EUW1_101", "EUN1_102", "bad"}
			default:
				t.Error("offset")
			}
			w := httptest.NewRecorder()
			json.NewEncoder(w).Encode(list)
			return w.Result()
		})
		root := t.TempDir()
		for i, expected := range []int{101, 1, 101} {
			calls = 0
			r := newReport(c.platform)
			r.scan(t.Context(), c, "deep", i == 2, root)
			if calls != expected || r.UniqueIDs != 101 || r.LCU.Confirmed2400 != 1 || r.SGP.Confirmed2400 != 2 || r.SGPExtraMayhem != 1 || r.Mayhem != 2 || r.SGP.Foreign != 1 || r.SGP.Invalid != 1 || r.Details != 100 || r.Failed != 1 || r.Pending != 0 || r.EarliestUTC >= r.LatestUTC {
				t.Fatal(calls, r.summary)
			}
			if r.TenBothPositive != 2 || r.ByRole["enemy"].BothPositive != 10 || r.ByRole["ally"].AugmentsPositive != 8 || r.ByRole["self"].Players != 2 {
				t.Fatal(r.summary)
			}
			if i == 0 {
				dir, e := r.save(root)
				if e != nil {
					t.Fatal(e)
				}
				f, e := os.Open(filepath.Join(dir, "players.csv"))
				if e != nil {
					t.Fatal(e)
				}
				rows, e := csv.NewReader(f).ReadAll()
				f.Close()
				if e != nil || len(rows) != 21 || rows[1][9] != "0" || rows[1][10] != "" || rows[1][20] != "1238" {
					t.Fatal(e, rows)
				}
			}
		}
		err := filepath.Walk(root, func(path string, info os.FileInfo, e error) error {
			if e != nil || info.IsDir() {
				return e
			}
			b, e := os.ReadFile(path)
			for _, bad := range []string{"private-identifier", "private-name", "local-pass", "test-session", "unused-entitlement"} {
				if strings.Contains(path+string(b), bad) {
					t.Error("secret in output")
				}
			}
			return e
		})
		if err != nil {
			t.Fatal(err)
		}
	})
	t.Run("ARAM-05 ARAM-07 demo missing enemy and empty item slots", func(t *testing.T) {
		r := demo()
		if r.TenItemsPositive != 1 || r.TenAugmentFields != 0 || r.Totals.BothPositive != 9 || r.TenBothPositive != 0 {
			t.Fatal(r.summary)
		}
		g, e := analyze(object{"gameId": 1, "queueId": 2400, "participants": []any{object{"item6": 123, "item1": 0, "playerAugment1": 0}}}, 1, "EUN1", "user")
		if e != nil {
			t.Fatal(e)
		}
		var stats coverage
		stats.add(g.Players[0])
		if stats.ItemsPositive != 0 || stats.AugmentsPositive != 0 || stats.AugmentFields != 1 || stats.ItemFields != 1 {
			t.Fatal(stats)
		}
	})
	t.Run("ARAM-06 account switch and retry-after", func(t *testing.T) {
		c := mock(t, func(w http.ResponseWriter, q *http.Request) { w.Header().Set("Retry-After", "90"); w.WriteHeader(429) })
		if _, e := c.get(t.Context(), "/test"); e == nil || e.Error() != "HTTP 429" {
			t.Fatal(e)
		}
		c.owner = "different-account"
		if e := c.account(t.Context()); e == nil {
			t.Fatal("account change missed")
		}
		ctx, cancel := context.WithCancel(t.Context())
		cancel()
		c.next = time.Now().Add(time.Hour)
		if _, e := c.get(ctx, "/test"); e == nil {
			t.Fatal("cancellation missed")
		}
	})
}
func TestSlots(t *testing.T) {
	t.Run("ARAM-05 all ten return 7+4 numeric slots with empty extras", func(t *testing.T) {
		g := game{Queue: 2400}
		for i := 1; i <= 10; i++ {
			p := player{Participant: int64(i), Role: "unknown"}
			p.Items[0] = 3001
			p.Augments = [6]int64{21, 22, 23, 0, -1, -1}
			g.Players = append(g.Players, p)
		}
		r := newReport("EUN1")
		r.add(g, true, false)
		if r.TenBaseSlots != 1 || r.Totals.Augments[3].Returned != 10 || r.Totals.Augments[3].Positive != 0 || r.Totals.Augments[4].Returned != 0 || !strings.Contains(r.text(), "playerAugment6") {
			t.Fatal(r.text())
		}
	})
	t.Run("ARAM-02 ARAM-03 ARAM-04 refused deep list retains recent result", func(t *testing.T) {
		c := mock(t, func(w http.ResponseWriter, q *http.Request) {
			if strings.HasSuffix(q.URL.Path, "/matches") {
				fmt.Fprint(w, `{"games":[{"gameId":9}]}`)
				return
			}
			json.NewEncoder(w).Encode(fixture(9))
		})
		c.europe.Transport = handler(func(q *http.Request) *http.Response {
			w := httptest.NewRecorder()
			w.WriteHeader(403)
			return w.Result()
		})
		r := newReport(c.platform)
		r.scan(t.Context(), c, "deep", false, t.TempDir())
		if !r.SGP.incomplete() || r.LCU.incomplete() || r.Mayhem != 1 || r.SGPExtraMayhem != 0 {
			t.Fatal(r.summary)
		}
	})
}

func TestEnglishReports(t *testing.T) {
	t.Run("ARAM-08 English file names and demo report text", func(t *testing.T) {
		dir, err := demo().save(t.TempDir())
		if err != nil {
			t.Fatal(err)
		}
		for name, expected := range map[string]string{
			"summary.txt":  "Offline demo using simulated records",
			"summary.json": `"Stop": "simulated data"`,
			"players.csv":  "participantId,team,role,champion",
		} {
			data, err := os.ReadFile(filepath.Join(dir, name))
			if err != nil {
				t.Fatal(err)
			}
			if !strings.Contains(string(data), expected) {
				t.Errorf("%s is missing %q", name, expected)
			}
		}
	})
}
