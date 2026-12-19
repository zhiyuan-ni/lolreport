package desktop

import (
	"encoding/base64"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestEuropeRoute(t *testing.T) {
	t.Run("ARAM-09 use only the configured platform and a known EU host", func(t *testing.T) {
		config := `region_data:
  NA:
    player_platform_edge_url: https://unrelated.invalid
  EUW:
    servers:
      player_platform_edge:
        player_platform_edge_url: "https://euc1-green.pp.sgp.pvp.net/" # active EU route
  EUNE:
    player_platform_edge:
      player_platform_edge_url: https://euc.pp.riotgames.com
`
		for _, tc := range []struct{ platform, want string }{
			{"EUW1", "euc1-green.pp.sgp.pvp.net"}, {"EUN1", "euc.pp.riotgames.com"},
		} {
			h, src := configuredRoute(strings.NewReader(config), tc.platform)
			if h != tc.want || src != "client configuration" {
				t.Fatal(h, src)
			}
		}
		c := mock(t, nil)
		c.installDir = t.TempDir()
		if h, _ := europeRoute(c.installDir, "EUW1"); h != defaultEU {
			t.Fatal(h)
		}
		malicious := strings.Replace(config, "euc1-green.pp.sgp.pvp.net", "euc1-green.pp.sgp.pvp.net@untrusted.invalid", 1)
		if e := os.WriteFile(filepath.Join(c.installDir, "system.yaml"), []byte(malicious), 0600); e != nil {
			t.Fatal(e)
		}
		r := newReport(c.platform)
		r.list(t.Context(), c, true)
		if r.SGPDiagnostics.Host != "" || !r.SGP.incomplete() {
			t.Fatal("unrecognized host accepted")
		}
	})
}

func mockSessions(c *client, sessions ...string) *int {
	local := c.local.Transport
	n := 0
	c.local.Transport = handler(func(q *http.Request) *http.Response {
		if q.URL.Path != "/entitlements/v1/token" {
			resp, err := local.RoundTrip(q)
			if err != nil {
				panic(err)
			}
			return resp
		}
		w := httptest.NewRecorder()
		json.NewEncoder(w).Encode(object{"subject": c.owner, "accessToken": sessions[min(n, len(sessions)-1)], "token": "unused-entitlement"})
		n++
		return w.Result()
	})
	return &n
}

func TestHistoryAuthorization(t *testing.T) {
	t.Run("ARAM-03 ARAM-09 ARAM-13 ten full pages followed by an empty page", func(t *testing.T) {
		c := mock(t, nil)
		calls := 0
		c.europe.Transport = handler(func(q *http.Request) *http.Response {
			w := httptest.NewRecorder()
			if q.URL.Scheme != "https" || q.URL.Host != defaultEU || q.URL.Path != "/match-history-query/v1/products/lol/player/"+c.owner ||
				q.Header.Get("Authorization") != "Bearer test-session" {
				t.Fatal("unexpected history destination or authorization")
			}
			offset, count := (calls-1)*100, 100
			if calls == 0 {
				offset, count = 0, 1
			}
			calls++
			if calls > 12 || q.URL.RawQuery != fmt.Sprintf("startIndex=%d&count=%d&tagsQueryType=AND", offset, count) {
				t.Fatal("incorrect history pagination")
			}
			ids := []string{}
			if count == 1 {
				ids = append(ids, "EUW1_9999")
			} else if offset < 1000 {
				for i := 1; i <= count; i++ {
					ids = append(ids, fmt.Sprintf("EUW1_%d", offset+i))
				}
			}
			json.NewEncoder(w).Encode(ids)
			return w.Result()
		})
		r := newReport(c.platform)
		r.list(t.Context(), c, true)
		if calls != 12 || r.SGP.UniqueIDs != 1000 || r.SGP.Pages != 11 || r.SGP.Stop != "empty page" || r.from[9999].SGP || !r.from[1000].SGP {
			t.Fatal("page counts or preflight handling changed", r.SGP)
		}
	})
	t.Run("ARAM-13 only the signed-in player's access token can authorize a history request", func(t *testing.T) {
		for _, data := range []object{
			{"subject": "private-identifier", "token": "wrong-field"},
			{"subject": "private-identifier", "accessToken": " "},
			{"subject": "private-identifier", "accessToken": 123},
			{"subject": "another-player", "accessToken": "opaque"},
			{"subject": "PRIVATE-IDENTIFIER", "accessToken": "opaque"},
			{"accessToken": "opaque"},
		} {
			c := mock(t, nil)
			local := c.local.Transport
			c.local.Transport = handler(func(q *http.Request) *http.Response {
				if q.URL.Path == "/entitlements/v1/token" {
					w := httptest.NewRecorder()
					json.NewEncoder(w).Encode(data)
					return w.Result()
				}
				res, err := local.RoundTrip(q)
				if err != nil {
					t.Fatal(err)
				}
				return res
			})
			r := newReport(c.platform)
			r.list(t.Context(), c, true)
			if !r.SGP.incomplete() || len(r.SGPDiagnostics.Checks) != 0 {
				t.Fatal("unconfirmed access was allowed")
			}
		}
	})
	t.Run("ARAM-10 ARAM-13 ownership checked on initial load and session change", func(t *testing.T) {
		fake := func(id string) string {
			b, _ := json.Marshal(object{"sub": id})
			return "test." + base64.RawURLEncoding.EncodeToString(b) + ".test"
		}
		c := mock(t, nil)
		session := fake(c.owner)
		if got, hints := historySession(object{"accessToken": session}, c.owner); got != session || hints.Account != "match" {
			t.Fatal("matching session was not recognized")
		}
		if got, _ := historySession(object{"accessToken": session, "subject": "different"}, c.owner); got != "" {
			t.Fatal("conflicting account metadata accepted")
		}
		reads := mockSessions(c, session, fake("another-player"))
		calls := 0
		c.europe.Transport = handler(func(q *http.Request) *http.Response {
			calls++
			w := httptest.NewRecorder()
			w.WriteHeader(401)
			return w.Result()
		})
		r := newReport(c.platform)
		r.list(t.Context(), c, true)
		d := r.SGPDiagnostics
		if calls != 1 || *reads != 2 || d.SessionRecheck != "failed" || d.NewSession == nil || d.NewSession.Account != "mismatch" {
			t.Fatal("session ownership was not rechecked")
		}
	})
}

func TestSessionRecovery(t *testing.T) {
	t.Run("ARAM-09 ARAM-10 preflight then resume the same page once with an updated session", func(t *testing.T) {
		c := mock(t, nil)
		reads := mockSessions(c, "test-first", "test-second")
		calls := 0
		c.europe.Transport = handler(func(q *http.Request) *http.Response {
			calls++
			w := httptest.NewRecorder()
			count, offset, session := 100, 0, "test-first"
			if calls == 1 {
				count = 1
			}
			if calls >= 3 {
				offset = 100
			}
			if calls == 4 {
				session = "test-second"
			}
			expected := fmt.Sprintf("startIndex=%d&count=%d&tagsQueryType=AND", offset, count)
			if q.URL.RawQuery != expected || q.URL.Host != defaultEU || q.Header.Get("Authorization") != "Bearer "+session {
				t.Error("wrong request sequence")
			}
			switch calls {
			case 1:
				fmt.Fprint(w, `["EUW1_1"]`)
			case 2:
				var ids []string
				for i := 1; i <= 100; i++ {
					ids = append(ids, fmt.Sprintf("EUW1_%d", i))
				}
				json.NewEncoder(w).Encode(ids)
			case 3:
				w.WriteHeader(403)
				fmt.Fprint(w, `{"message":"session expired"}`)
			case 4:
				fmt.Fprint(w, `["EUW1_101"]`)
			default:
				t.Fatal("unexpected extra request")
			}
			return w.Result()
		})
		r := newReport(c.platform)
		r.list(t.Context(), c, true)
		d := r.SGPDiagnostics
		if *reads != 2 || calls != 4 || r.SGP.Pages != 2 || r.SGP.UniqueIDs != 101 || r.SGP.incomplete() || d.SessionRecheck != "changed" || len(d.Checks) != 4 || d.Checks[2].HTTP != 403 || d.Checks[3].Stage != "retry" {
			t.Fatal(r.SGP, d)
		}
	})
	t.Run("ARAM-10 unchanged session or explicit denial stops the walk", func(t *testing.T) {
		for _, tc := range []struct {
			code  int
			body  string
			reads int
		}{
			{401, "invalid_token", 2}, {403, "", 2}, {403, "Forbidden", 1}, {403, "insufficient_scope", 1}, {403, "<html>Denied</html>", 1},
		} {
			c := mock(t, nil)
			reads := mockSessions(c, "same-session")
			calls := 0
			c.europe.Transport = handler(func(q *http.Request) *http.Response {
				calls++
				w := httptest.NewRecorder()
				w.WriteHeader(tc.code)
				fmt.Fprint(w, tc.body)
				return w.Result()
			})
			r := newReport(c.platform)
			r.list(t.Context(), c, true)
			if calls != 1 || *reads != tc.reads || r.SGP.Pages != 0 || !r.SGP.incomplete() || r.SGPDiagnostics.Checks[0].Stage != "preflight" {
				t.Fatal(tc, calls, *reads, r.SGP)
			}
		}
	})
	t.Run("ARAM-10 second refusal ends the scan without a third request", func(t *testing.T) {
		c := mock(t, nil)
		reads := mockSessions(c, "first", "second", "third")
		calls := 0
		c.europe.Transport = handler(func(q *http.Request) *http.Response {
			calls++
			w := httptest.NewRecorder()
			w.WriteHeader(401)
			return w.Result()
		})
		r := newReport(c.platform)
		r.list(t.Context(), c, true)
		if calls != 2 || *reads != 2 || r.SGP.Stop != "HTTP 401" {
			t.Fatal(calls, *reads, r.SGP)
		}
	})
}

func TestSafeDiagnostics(t *testing.T) {
	t.Run("ARAM-10 ARAM-11 specific refusal labels take priority over session hints", func(t *testing.T) {
		for body, want := range map[string]string{
			"Forbidden":                           "forbidden",
			"Forbidden: insufficient_scope":       "insufficient scope",
			"Forbidden: access denied":            "access denied",
			"access_denied":                       "access denied",
			"permission_denied":                   "insufficient permissions",
			"Forbidden: insufficient permissions": "insufficient permissions",
		} {
			c := mock(t, nil)
			reads := mockSessions(c, "first", "second")
			calls := 0
			c.europe.Transport = handler(func(q *http.Request) *http.Response {
				calls++
				w := httptest.NewRecorder()
				w.Header().Set("WWW-Authenticate", "Bearer invalid_token expired")
				w.WriteHeader(403)
				json.NewEncoder(w).Encode(object{"message": body, "detail": "private-detail"})
				return w.Result()
			})
			r := newReport(c.platform)
			r.list(t.Context(), c, true)
			d := r.SGPDiagnostics
			if calls != 1 || *reads != 1 || len(d.Checks) != 1 || d.Checks[0].Result != "HTTP 403 ("+want+")" || d.SessionRecheck != "skipped after access refusal" {
				t.Fatal(body, d)
			}
		}
	})
	fakeSession := func(id string) string {
		b, _ := json.Marshal(object{"sub": id, "exp": 1})
		return "sample." + base64.RawURLEncoding.EncodeToString(b) + ".sample"
	}
	t.Run("ARAM-10 mismatched player stops before any remote request", func(t *testing.T) {
		c := mock(t, nil)
		mockSessions(c, fakeSession("other-player"))
		r := newReport(c.platform)
		r.list(t.Context(), c, true)
		if !r.SGP.incomplete() || r.SGPDiagnostics.Session.Account != "mismatch" || len(r.SGPDiagnostics.Checks) != 0 {
			t.Fatal(r.SGPDiagnostics)
		}
	})
	t.Run("ARAM-11 diagnostic fields contain no session, identifiers or raw error text", func(t *testing.T) {
		c := mock(t, nil)
		session := fakeSession(c.owner)
		mockSessions(c, session)
		c.europe.Transport = handler(func(q *http.Request) *http.Response {
			w := httptest.NewRecorder()
			w.Header().Set("WWW-Authenticate", "Bearer invalid_token "+session)
			w.WriteHeader(403)
			json.NewEncoder(w).Encode(object{"user": c.owner, "detail": "sensitive-detail", "credential": session})
			return w.Result()
		})
		r := newReport(c.platform)
		r.list(t.Context(), c, true)
		d := r.SGPDiagnostics
		if d.Session.Account != "match" || d.Session.Expiry != "expired by local clock" || d.Checks[0].Result != "HTTP 403 (invalid session reported)" || d.SessionRecheck != "unchanged" {
			t.Fatal(d)
		}
		dir, err := r.save(t.TempDir())
		if err != nil {
			t.Fatal(err)
		}
		for _, file := range []string{"summary.json", "summary.txt"} {
			b, err := os.ReadFile(filepath.Join(dir, file))
			if err != nil {
				t.Fatal(err)
			}
			text := string(b)
			for _, bad := range []string{session, "sensitive-detail", c.owner, "Bearer", "local-pass", "/player/"} {
				if strings.Contains(text, bad) {
					t.Fatal("private data in " + file)
				}
			}
			if !strings.Contains(text, "preflight") || !strings.Contains(text, "invalid session reported") || !strings.Contains(text, "LCU entitlements access token") {
				t.Fatal("missing diagnostic labels")
			}
		}
	})
}
