package desktop

import (
	"encoding/csv"
	"encoding/json"
	"fmt"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func sampleLog(id int, region, owner string) string {
	return fmt.Sprintf("Launch \"-GameID=%d\" \"-PlatformID=%s\"\nPUUID() ConnectionState(0)\nPUUID(%s) ConnectionState(1)\n", id, region, owner)
}

func writeLog(t *testing.T, c *client, name, data string) {
	t.Helper()
	dir := filepath.Join(c.installDir, "Logs", "GameLogs", name)
	if err := os.MkdirAll(dir, 0700); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(dir, name+"_r3dlog.txt"), []byte(data), 0600); err != nil {
		t.Fatal(err)
	}
}

func TestGameLogs(t *testing.T) {
	t.Run("ARAM-12 bounded player record and exact European platform", func(t *testing.T) {
		valid := sampleLog(123, "EUN1", "owner")
		if id := logID(strings.NewReader(valid+"Later event PUUID(other)"), "EUN1", "owner"); id != 123 {
			t.Fatal("expected a matching launch record")
		}
		for _, bad := range []string{
			sampleLog(123, "EUW1", "owner"),
			sampleLog(123, "EUN1", "other") + "Later event PUUID(owner)",
			valid + "PUUID(other) ConnectionState(0)",
			valid + valid, sampleLog(0, "EUN1", "owner"),
			strings.Repeat("x", 64<<10) + valid,
			strings.Replace(valid, "123", "123suffix", 1),
		} {
			if logID(strings.NewReader(bad), "EUN1", "owner") > 0 {
				t.Fatal("accepted a log without unambiguous ownership and platform")
			}
		}
	})

	t.Run("ARAM-04 ARAM-07 ARAM-12 separate local history, deduplication and cache", func(t *testing.T) {
		requests := 0
		c := mock(t, func(w http.ResponseWriter, q *http.Request) {
			switch {
			case strings.HasSuffix(q.URL.Path, "/matches"):
				fmt.Fprint(w, `{"games":[{"gameId":1,"queueId":2400}]}`)
			case strings.HasSuffix(q.URL.Path, "/games/1"):
				requests++
				json.NewEncoder(w).Encode(fixture(1))
			case strings.HasSuffix(q.URL.Path, "/games/2"):
				requests++
				json.NewEncoder(w).Encode(fixture(2))
			case strings.HasSuffix(q.URL.Path, "/games/3"):
				requests++
				fmt.Fprint(w, `{"gameId":3,"queueId":3140}`)
			case strings.HasSuffix(q.URL.Path, "/games/7"):
				requests++
				json.NewEncoder(w).Encode(modeGame(7, 3100, 0, 0))
			default:
				t.Fatal("unexpected local request")
			}
		})
		c.installDir = t.TempDir()
		root := t.TempDir()
		for i, id := range []int{1, 2, 2, 3, 7} {
			writeLog(t, c, fmt.Sprint(i), sampleLog(id, c.platform, c.owner)+"private-log-text")
		}
		writeLog(t, c, "foreign", sampleLog(4, "EUN1", c.owner))
		writeLog(t, c, "other", sampleLog(5, c.platform, "other"))
		for _, hits := range []int{0, 3} {
			r := newReport(c.platform)
			r.scan(t.Context(), c, "logs", false, root)
			s := r.GameLogs
			if s == nil || s.incomplete() || s.Files != 7 || s.Skipped != 2 || s.UniqueIDs != 3 || s.ExtraIDs != 2 || s.ExtraMayhem != 1 ||
				r.LCU.Confirmed2400 != 1 || r.SGPExtraMayhem != 0 || r.SGPDiagnostics != nil || r.Mayhem != 2 ||
				r.CacheHits != hits || requests != 4 || r.Failed != 0 || r.Pending != 0 || r.OtherQueues != 1 || r.Matches != 2 {
				t.Fatal(s, r.summary)
			}
			dir, err := r.save(root)
			if err != nil {
				t.Fatal(err)
			}
			for _, name := range []string{"summary.json", "summary.txt", "players.csv"} {
				b, err := os.ReadFile(filepath.Join(dir, name))
				if err != nil || strings.Contains(string(b), c.owner) || strings.Contains(string(b), "private-log-text") {
					t.Fatal("unsafe or missing report")
				}
				if name == "players.csv" {
					rows, err := csv.NewReader(strings.NewReader(string(b))).ReadAll()
					if err != nil || len(rows) != 21 || rows[0][21] != "gameLog" || rows[1][21] != "true" || rows[11][2] != "false" || rows[11][21] != "true" {
						t.Fatal("incorrect source attribution")
					}
				}
			}
		}
		r := newReport(c.platform)
		r.scan(t.Context(), c, "lcu", false, root)
		if r.GameLogs != nil || r.Mayhem != 1 || r.UniqueIDs != 1 {
			t.Fatal("logs leaked into recent history")
		}
	})

	t.Run("ARAM-06 ARAM-12 no log-only Mayhem cache without player confirmation", func(t *testing.T) {
		c := mock(t, func(w http.ResponseWriter, q *http.Request) {
			if strings.HasSuffix(q.URL.Path, "/matches") {
				fmt.Fprint(w, `{"games":[]}`)
				return
			}
			g := fixture(2)
			delete(g, "participantIdentities")
			json.NewEncoder(w).Encode(g)
		})
		c.installDir = t.TempDir()
		root := t.TempDir()
		r := newReport(c.platform)
		r.scan(t.Context(), c, "logs", false, root)
		if !r.GameLogs.incomplete() {
			t.Fatal("missing directory reported as complete")
		}
		writeLog(t, c, "sample", sampleLog(2, c.platform, c.owner))
		r = newReport(c.platform)
		r.scan(t.Context(), c, "logs", false, root)
		files, err := os.ReadDir(cacheDir(root, c))
		if err != nil || len(files) != 0 || r.Failed != 1 || r.Mayhem != 0 || r.GameLogs.ExtraMayhem != 0 {
			t.Fatal("unconfirmed match counted or cached")
		}
	})
}
