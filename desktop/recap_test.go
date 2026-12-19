package desktop

import (
	"encoding/csv"
	"encoding/json"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestAutomatic(t *testing.T) {
	t.Run("ARAM-16 select only automatic personal snapshots on a single-profile installation", func(t *testing.T) {
		root := t.TempDir()
		profile := filepath.Join(root, "private-cache", "profile")
		if e := os.MkdirAll(profile, 0700); e != nil {
			t.Fatal(e)
		}
		source := demo()
		source.Region = "EUW1"
		source.Automatic = true
		dir, e := source.save(root)
		if e != nil {
			t.Fatal(e)
		}
		fake := filepath.Join(root, "reports", "99999999-999999.999-EUW1")
		if e := os.MkdirAll(fake, 0700); e != nil {
			t.Fatal(e)
		}
		if e := os.WriteFile(filepath.Join(fake, "summary.json"), []byte(`{"Mayhem":12}`), 0600); e != nil {
			t.Fatal(e)
		}
		if e := os.WriteFile(filepath.Join(fake, "players.csv"), nil, 0600); e != nil {
			t.Fatal(e)
		}
		if lastAuto(root) != dir {
			t.Fatal("did not find the automatic snapshot")
		}
		if e := os.WriteFile(filepath.Join(fake, "summary.json"), []byte(`{"Automatic":true,"Matches":25,"Modes":{"custom":25}}`), 0600); e != nil {
			t.Fatal(e)
		}
		if lastAuto(root) != dir {
			t.Fatal("ARAM-100 a legacy custom-only scan displaced a usable snapshot")
		}
		if e := os.MkdirAll(filepath.Join(root, "private-cache", "second"), 0700); e != nil {
			t.Fatal(e)
		}
		if lastAuto(root) != "" {
			t.Fatal("selected a snapshot from multiple profiles")
		}
	})
	t.Run("ARAM-17 add personal statistics once and leave the other rows blank", func(t *testing.T) {
		root := t.TempDir()
		calls := 0
		raw := fixture(6)
		raw["gameDuration"] = 910
		for i, v := range raw["participants"].([]object) {
			p := obj(v)
			if nested := obj(p["stats"]); nested != nil {
				p = nested
			}
			p["totalDamageDealtToChampions"] = 90000 - i
			p["kills"] = 9 + i
			p["deaths"] = 0
			p["assists"] = 21
			p["win"] = true
		}
		c := mock(t, func(w http.ResponseWriter, q *http.Request) {
			calls++
			if !strings.HasSuffix(q.URL.Path, "/games/6") {
				t.Fatal("wrong request")
			}
			json.NewEncoder(w).Encode(raw)
		})
		dir := cacheDir(root, c)
		if e := os.MkdirAll(dir, 0700); e != nil {
			t.Fatal(e)
		}
		legacy := game{ID: 6, Queue: 2400, Players: []player{{Role: "self"}}}
		b, _ := json.Marshal(legacy)
		if e := writeCache(filepath.Join(dir, "6.json"), b); e != nil {
			t.Fatal(e)
		}
		for i := 0; i < 2; i++ {
			r := newReport(c.platform)
			r.UniqueIDs = 1
			r.order = []int64{6}
			r.details(t.Context(), c, false, root, nil)
			if calls != 1 || r.CacheHits != i || r.Mayhem != 1 {
				t.Fatal("expected a single upgrade request", calls, r.CacheHits, r.Mayhem)
			}
			s := r.games[0].Personal
			if s == nil || s.Won != 1 || s.Kills != 9 || s.Deaths != 0 || s.Assists != 21 || s.Seconds != 910 || s.TopDamage != 1 || s.Pentas != -1 {
				t.Fatal(s)
			}
			if i == 1 {
				path, err := r.save(root)
				if err != nil {
					t.Fatal(err)
				}
				f, err := os.Open(filepath.Join(path, "players.csv"))
				if err != nil {
					t.Fatal(err)
				}
				defer f.Close()
				rows, err := csv.NewReader(f).ReadAll()
				if err != nil || len(rows) != 11 || rows[1][21] != "910" || rows[1][24] != "0" || rows[1][28] != "" {
					t.Fatal("missing or misplaced values", err)
				}
				for _, row := range rows[2:] {
					if strings.Join(row[21:len(row)-1], "") != "" || row[len(row)-1] != "2400" {
						t.Fatal("another player's performance was exported")
					}
				}
			}
		}
		delete(raw["participants"].([]object)[1]["stats"].(object), "totalDamageDealtToChampions")
		body, _ := json.Marshal(raw)
		var decoded any
		dec := json.NewDecoder(strings.NewReader(string(body)))
		dec.UseNumber()
		if e := dec.Decode(&decoded); e != nil {
			t.Fatal(e)
		}
		g, err := analyze(decoded, 6, "EUW1", "private-identifier")
		if err != nil || g.Personal.TopDamage != -1 {
			t.Fatal("claimed first place without complete damage data")
		}
	})
}
