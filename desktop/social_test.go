package desktop

import (
	"encoding/json"
	"fmt"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func testRosterGame(id int64) object {
	var people, slots []any
	for i := 1; i <= 10; i++ {
		uid := fmt.Sprintf("account-test-%d", i)
		if i == 1 {
			uid = "private-identifier"
		}
		p := object{"participantId": i, "teamId": 100 + 100*((i-1)/5), "championId": i, "win": true}
		if i%2 == 0 {
			p["puuid"] = uid
			p["gameName"] = "MatchName"
		} else {
			people = append(people, object{"participantId": i, "player": object{"puuid": uid, "gameName": "OtherName"}})
		}
		slots = append(slots, p)
	}
	return object{"gameId": id, "queueId": 2400, "gameCreation": int64(1768241000000), "participants": slots, "participantIdentities": people}
}
func TestSocialRefresh(t *testing.T) {
	t.Run("ARAM-24 automatic cache upgrade, current friends and private outputs", func(t *testing.T) {
		calls := 0
		c := mock(t, func(w http.ResponseWriter, q *http.Request) {
			switch q.URL.Path {
			case "/lol-chat/v1/friends":
				json.NewEncoder(w).Encode([]object{
					{"puuid": "account-test-2", "gameName": "Partner", "note": "forbidden-note", "relationshipOnRiot": "friend"},
					{"puuid": "account-test-7", "gameName": "Opponent", "relationshipOnRiot": "friend"},
					{"puuid": "account-test-3", "gameName": "Unconfirmed", "relationshipOnRiot": "pending"},
					{"puuid": "unused", "gameName": "NotInGame", "relationshipOnRiot": "friend"},
				})
			case "/lol-match-history/v1/games/128":
				calls++
				json.NewEncoder(w).Encode(testRosterGame(128))
			default:
				t.Fatal("unexpected request")
			}
		})
		s, e := c.readFriends(t.Context())
		if e != nil {
			t.Fatal(e)
		}
		root := t.TempDir()
		dir := cacheDir(root, c)
		if err := os.MkdirAll(dir, 0700); err != nil {
			t.Fatal(err)
		}
		old, err := analyze(testRosterGame(128), 128, c.platform, c.owner)
		if err != nil {
			t.Fatal(err)
		}
		file := filepath.Join(dir, "128.json")
		data, _ := json.Marshal(old)
		if e = writeCache(file, data); e != nil {
			t.Fatal(e)
		}
		for i := 0; i < 2; i++ {
			r := newReport(c.platform)
			r.social = s
			r.order = []int64{128}
			r.UniqueIDs = 1
			r.details(t.Context(), c, false, root, nil)
			if calls != 1 || r.CacheHits != i || len(r.games) != 1 || !linkedRoster(r.games[0]) {
				t.Fatal("cache upgrade failed")
			}
			snap := s.snapshot(r.games)
			if len(snap.Names) != 2 || len(snap.Matches[128].Enemies) != 1 || len(snap.Matches[128].Allies) != 1 {
				t.Fatal("wrong social scope")
			}
			if picks := snap.Matches[128].Picks; len(picks) != 1 || picks[0] != 2 {
				t.Fatal("ARAM-27 expected only the allied friend's champion")
			}
			data, _ = json.Marshal(snap)
			if !strings.Contains(string(data), "Partner") || !strings.Contains(string(data), "Opponent") {
				t.Fatal("missing names")
			}
			for _, bad := range []string{"NotInGame", "forbidden-note", "Unconfirmed", "account-test", "private-identifier", r.games[0].Players[1].Link} {
				if strings.Contains(string(data), bad) {
					t.Fatal("social privacy failure")
				}
			}
		}
		raw, e := os.ReadFile(file)
		if e != nil {
			t.Fatal(e)
		}
		for _, bad := range []string{"account-test", "private-identifier", "Partner", "OtherName", "MatchName", "forbidden-note"} {
			if strings.Contains(string(raw), bad) {
				t.Fatal("identity in cache")
			}
		}
	})
	t.Run("ARAM-24 reject incomplete rosters and isolate cached profiles", func(t *testing.T) {
		if accountLink("a", "test-user") == accountLink("b", "test-user") {
			t.Fatal("profiles overlap")
		}
		if _, e := parseFriends([]any{}, "me"); e == nil {
			t.Fatal("empty list accepted")
		}
		raw := testRosterGame(10)
		g, _ := analyze(raw, 10, "EUW1", "private-identifier")
		raw["participants"].([]any)[3].(object)["puuid"] = "account-test-2"
		roster := &socialRoster{names: map[string]string{}}
		if roster.attach(&g, raw, "private-identifier") || linkedRoster(g) {
			t.Fatal("duplicate account accepted")
		}
		delete(raw["participants"].([]any)[3].(object), "puuid")
		if roster.attach(&g, raw, "private-identifier") {
			t.Fatal("missing account accepted")
		}
	})
}

func TestGallerySnapshot(t *testing.T) {
	t.Run("ARAM-161 repeated visitors stay anonymous through a team switch", func(t *testing.T) {
		build := func(id int64) game {
			g := game{ID: id, Queue: mayhemQueue, Players: []player{{Role: "self"}}}
			for j := 1; j <= 9; j++ {
				role := "ally"
				if j > 4 {
					role = "enemy"
				}
				g.Players = append(g.Players, player{Role: role, Link: fmt.Sprintf("%032x", id*100+int64(j)), Champion: int64(j)})
			}
			return g
		}
		older, newer, partial, custom := build(10), build(20), build(30), build(40)
		friend, guest := older.Players[2].Link, older.Players[6].Link
		newer.Players[2].Link = friend
		newer.Players[1].Link = guest
		partial.Players[4].Link = older.Players[4].Link
		partial.Players[3].Link = ""
		custom.Queue = 0
		custom.Players[5].Link = older.Players[5].Link
		s := &socialRoster{friends: map[string]string{friend: "Partner"}, names: map[string]string{guest: "VisitorName"}}
		snap := s.snapshot([]game{older, newer, newer, partial, custom})
		if len(snap.Matches) != 2 || len(snap.Names) != 1 || !snap.Names[0].Friend || len(snap.Guests) != 2 {
			t.Fatal("unexpected gallery roster or private contact count")
		}
		if a, b := snap.Guests[10], snap.Guests[20]; len(a) != 1 || len(b) != 1 || a[0] != -1 || b[0] != 1 {
			t.Fatal("guest references must only preserve team and recurrence")
		}
		raw, err := json.Marshal(snap)
		if err != nil {
			t.Fatal(err)
		}
		for _, bad := range []string{"VisitorName", guest, friend} {
			if strings.Contains(string(raw), bad) {
				t.Fatal("identity leaked into gallery visitor data")
			}
		}
	})
}
