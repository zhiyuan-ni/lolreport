package desktop

import (
	"encoding/csv"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// modeGame builds a finished match. Each side lists the sub-team of a player,
// or zero in modes without sub-teams.
func modeGame(id, queue int, teams ...int) object {
	players, people := []any{}, []any{}
	for i, team := range teams {
		uid := fmt.Sprintf("account-test-%d", i+1)
		if i == 0 {
			uid = "private-identifier"
		}
		side := 100
		if i >= len(teams)/2 {
			side = 200
		}
		stats := object{"win": i == 0, "kills": i, "deaths": 1, "assists": 2, "totalDamageDealtToChampions": 9000 - i,
			"totalDamageTaken": 5, "goldEarned": 6, "playerSubteamId": team, "item0": 1001, "playerAugment1": 0}
		if team > 0 {
			stats["subteamPlacement"] = team
		}
		players = append(players, object{"participantId": i + 1, "teamId": side, "championId": i + 1, "stats": stats})
		people = append(people, object{"participantId": i + 1, "player": object{"puuid": uid, "gameName": "MatchName"}})
	}
	return object{"gameId": id, "queueId": queue, "gameDuration": 900, "gameCreation": int64(1768241000000 + id), "participants": players, "participantIdentities": people}
}

func roles(g game) string {
	out := ""
	for _, p := range g.Players {
		out += p.Role[:1]
	}
	return out
}

func TestCustomLobbies(t *testing.T) {
	t.Run("ARAM-99 explicit lobby markers take priority over a public or unknown queue", func(t *testing.T) {
		for _, marker := range []object{
			{"gameType": "CUSTOM_GAME"}, {"isCustomGame": true}, {"gameMode": "custom"}, {"queueType": "CUSTOM"},
		} {
			for _, q := range []int{2400, 99999} {
				raw := modeGame(42, q, 0, 0)
				for key, value := range marker {
					raw[key] = value
				}
				g, err := analyze(object{"info": raw}, 42, "EUW1", "private-identifier")
				if err != nil || g.recapped() || g.Queue != 0 || g.Personal != nil || len(g.Players) != 0 || g.Start != 0 {
					t.Fatal("custom details survived", marker, err)
				}
			}
		}
	})
	t.Run("ARAM-99 page past custom lobbies and suppress IDs shared across sources", func(t *testing.T) {
		root := t.TempDir()
		calls := 0
		c := mock(t, func(w http.ResponseWriter, q *http.Request) {
			switch filepath.Base(q.URL.Path) {
			case "matches":
				var rows []object
				if q.URL.Query().Get("begIndex") == "0" {
					for i := 1; i <= 20; i++ {
						rows = append(rows, object{"gameId": i, "queueId": 3270})
					}
				} else {
					rows = []object{{"gameId": 21, "queueId": 2400}, {"gameId": 22, "queueId": 2400},
						{"gameId": 23, "isCustomGame": true}, {"gameId": 24, "queueId": 0}}
				}
				json.NewEncoder(w).Encode(object{"games": rows})
			case "21":
				calls++
				json.NewEncoder(w).Encode(modeGame(21, 2400, make([]int, 10)...))
			case "22":
				calls++
				raw := modeGame(22, 2400, make([]int, 10)...)
				raw["gameType"] = "CUSTOM_GAME"
				json.NewEncoder(w).Encode(raw)
			default:
				t.Fatal("requested details for a known custom match")
			}
		})
		c.europe.Transport = handler(func(q *http.Request) *http.Response {
			w := httptest.NewRecorder()
			if q.URL.Query().Get("count") == "1" {
				fmt.Fprint(w, `["EUW1_1"]`)
			} else {
				fmt.Fprint(w, `["EUW1_1","EUW1_21","EUW1_22","EUW1_23","EUW1_24","EUW1_25"]`)
			}
			return w.Result()
		})
		// A full, once-eligible cached lobby must not trigger a player or roster upgrade.
		dir := cacheDir(root, c)
		if err := os.MkdirAll(dir, 0700); err != nil {
			t.Fatal(err)
		}
		old := game{ID: 25, Queue: 3270, Players: []player{{Role: "self"}, {Role: "enemy"}}}
		b, _ := json.Marshal(old)
		if err := writeCache(filepath.Join(dir, "25.json"), b); err != nil {
			t.Fatal(err)
		}
		for run := range 2 {
			r := newReport(c.platform)
			r.scan(t.Context(), c, "deep", false, root)
			if r.LCU.Pages != 2 || r.LCU.UniqueIDs != 1 || r.SGP.UniqueIDs != 1 || r.LCU.Listed2400 != 1 ||
				r.UniqueIDs != 1 || r.Checked != 1 || r.Details != 1 || r.Matches != 1 || r.Mayhem != 1 ||
				r.Totals.Players != 10 || r.OtherQueues != 0 || r.Failed+r.Pending != 0 || r.CacheHits != run ||
				len(r.games) != 1 || r.games[0].ID != 21 || calls != 2 {
				t.Fatal("custom lobby changed counts", run, calls, r.summary)
			}
		}
	})
}

func TestModes(t *testing.T) {
	five := make([]int, 10)
	t.Run("ARAM-35 parse every mode, split Arena by sub-team and keep practice outside", func(t *testing.T) {
		for _, queue := range []int{400, 420, 440, 450, 480, 700, 710, 900, 1900, 2300, 2400, 2450, 99999} {
			g, err := analyze(modeGame(1, queue, five...), 1, "EUW1", "private-identifier")
			if err != nil || !g.recapped() || roles(g) != "saaaaeeeee" || g.Personal.TopDamage != 1 || g.Personal.Placement != 0 {
				t.Fatal(queue, err, roles(g), g.Personal)
			}
		}
		g, err := analyze(modeGame(1, 1700, 3, 1, 2, 4, 1, 2, 3, 4), 1, "EUW1", "private-identifier")
		if err != nil || !g.recapped() || roles(g) != "seeeeeae" || g.Personal.Placement != 3 || g.Players[6].Team != 3 {
			t.Fatal("Arena teammates must share a sub-team", err, roles(g))
		}
		for _, queue := range []int{3140, 2000, 1100, 0, 3100, 3240, 3270, 3280} {
			if g, err := analyze(modeGame(1, queue, five...), 1, "EUW1", "private-identifier"); err != nil || g.recapped() || len(g.Players) != 0 {
				t.Fatal("excluded queue entered the recap", queue, err)
			}
		}
		if g, err := analyze(modeGame(1, 3270, 0), 1, "EUW1", "private-identifier"); err != nil || g.recapped() {
			t.Fatal("a solo custom lobby entered the recap", err)
		}
		bots := modeGame(1, 870, five...)
		bots["participants"] = bots["participants"].([]any)[:5]
		if g, err := analyze(bots, 1, "EUW1", "private-identifier"); err != nil || !g.recapped() {
			t.Fatal("cooperative games have no opponents", err)
		}
	})

	t.Run("ARAM-36 refetch queue-only cache records once, count modes and export the queue", func(t *testing.T) {
		replies := map[string]object{
			"1": modeGame(1, 440, five...), "2": modeGame(2, 1700, 2, 1, 2, 1), "3": modeGame(3, 3270, 0, 0),
			"4": modeGame(4, 3140, 0), "5": modeGame(5, 3270, 0),
		}
		calls := map[string]int{}
		c := mock(t, func(w http.ResponseWriter, q *http.Request) {
			id := filepath.Base(q.URL.Path)
			calls[id]++
			if replies[id] == nil {
				w.WriteHeader(404)
				return
			}
			json.NewEncoder(w).Encode(replies[id])
		})
		root := t.TempDir()
		dir := cacheDir(root, c)
		if err := os.MkdirAll(dir, 0700); err != nil {
			t.Fatal(err)
		}
		// Versions up to 0.12.0 kept only the ID, queue and start time.
		for id, queue := range map[int]int{1: 440, 2: 1700, 3: 3270, 4: 3140, 5: 3270, 6: 400} {
			if err := writeCache(filepath.Join(dir, fmt.Sprintf("%d.json", id)), []byte(fmt.Sprintf(`{"ID":%d,"Queue":%d,"Start":1768241000000,"Players":null}`, id, queue))); err != nil {
				t.Fatal(err)
			}
		}
		for run := range 2 {
			r := newReport(c.platform)
			r.social = &socialRoster{friends: map[string]string{}, names: map[string]string{}}
			r.order = []int64{1, 2, 3, 4, 5, 6}
			r.UniqueIDs = 6
			r.details(t.Context(), c, false, root, nil)
			if r.Matches != 2 || r.Mayhem != 0 || r.OtherQueues != 2 || r.Failed != 0 || len(r.games) != 2 ||
				r.UniqueIDs != 4 || r.Details != 4 || r.Pending != 0 || r.Checked != 4 ||
				r.Modes["ranked"] != 1 || r.Modes["arena"] != 1 || len(r.Modes) != 2 {
				t.Fatal(run, r.summary)
			}
			// Match 6 is gone from the client, so its old record stays queue-only.
			if calls["1"] != 1 || calls["2"] != 1 || calls["3"] != 0 || calls["4"] != 0 || calls["5"] != 0 || calls["6"] != run+1 {
				t.Fatal("unexpected requests", run, calls)
			}
			if text := r.text(); !strings.Contains(text, "Confirmed personal matches 2") || !strings.Contains(text, "Arena") || strings.Contains(text, "coverage in ARAM Mayhem") {
				t.Fatal(text)
			}
			path, err := r.save(root)
			if err != nil {
				t.Fatal(err)
			}
			f, err := os.Open(filepath.Join(path, "players.csv"))
			if err != nil {
				t.Fatal(err)
			}
			rows, err := csv.NewReader(f).ReadAll()
			f.Close()
			if err != nil || len(rows) != 15 {
				t.Fatal(err, len(rows))
			}
			last := len(rows[0]) - 1
			if rows[0][last] != "queue" || rows[0][last-1] != "placement" || rows[1][last] != "440" || rows[1][last-1] != "" ||
				rows[11][last] != "1700" || rows[11][last-1] != "2" || rows[12][last-1] != "" || rows[14][last] != "1700" {
				t.Fatal("wrong queue or placement", rows[0], rows[11])
			}
		}
	})

	t.Run("ARAM-37 link friends in Arena, skip bots and check an unlinkable roster once", func(t *testing.T) {
		social, err := parseFriends([]any{
			object{"puuid": "account-test-3", "gameName": "Partner", "relationshipOnRiot": "friend"},
			object{"puuid": "account-test-2", "gameName": "Opponent", "relationshipOnRiot": "friend"},
		}, "private-identifier")
		if err != nil {
			t.Fatal(err)
		}
		attach := func(raw object) game {
			g, err := analyze(raw, number(raw["gameId"]), "EUW1", "private-identifier")
			if err != nil {
				t.Fatal(err)
			}
			social.attach(&g, raw, "private-identifier")
			return g
		}
		arena := attach(modeGame(1, 1700, 2, 1, 2, 1, 3, 3))
		again := attach(modeGame(2, 1700, 2, 1, 2, 1, 3, 3))
		against := modeGame(3, 870, five...)
		for i, v := range against["participantIdentities"].([]any) {
			if i > 4 {
				obj(obj(v)["player"])["puuid"] = "00000000-0000-0000-0000-000000000000"
			}
		}
		bots := attach(against)
		if !linkedRoster(arena) || !linkedRoster(bots) {
			t.Fatal("expected complete rosters")
		}
		snap := social.snapshot([]game{arena, again, bots})
		// Two friends plus the three opponents who appeared in both Arena games.
		if len(snap.Names) != 5 || len(snap.Matches[1].Allies) != 1 || len(snap.Matches[1].Enemies) != 4 ||
			len(snap.Matches[3].Allies) != 2 || len(snap.Matches[3].Enemies) != 0 {
			t.Fatal(snap)
		}

		hidden := modeGame(4, 440, five...)
		hidden["participantIdentities"] = hidden["participantIdentities"].([]any)[:4]
		calls := 0
		c := mock(t, func(w http.ResponseWriter, q *http.Request) {
			calls++
			json.NewEncoder(w).Encode(hidden)
		})
		root := t.TempDir()
		for range 2 {
			r := newReport(c.platform)
			r.social, r.order, r.UniqueIDs = social, []int64{4}, 1
			r.details(t.Context(), c, false, root, nil)
			if calls != 1 || r.Matches != 1 || linkedRoster(r.games[0]) {
				t.Fatal("an unlinkable roster must not be fetched again", calls, r.summary)
			}
		}
	})
}
