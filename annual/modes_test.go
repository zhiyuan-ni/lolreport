package annual

import (
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestModeReference(t *testing.T) {
	t.Run("ARAM-35 group queues, exclude practice and keep new queues usable", func(t *testing.T) {
		for id, mode := range map[int64]string{400: "normal", 420: "ranked", 440: "ranked", 450: "aram", 480: "normal", 700: "clash",
			710: "ranked", 870: "bots", 900: "urf", 1700: "arena", 1710: "arena", 2300: "brawl", 2400: "mayhem", 2450: "mayhem",
			4300: "classic", 99999: "other", 3140: "", 2000: "", 1100: "", -1: ""} {
			if got := ModeOf(id); got != mode {
				t.Errorf("queue %d is %q, expected %q", id, got, mode)
			}
		}
		if q, ok := QueueOf(99999); !ok || q.Names[0] != "Queue 99999" {
			t.Fatal("unknown queue has no name", q)
		}
		for id, q := range modeTable().queues {
			if q.Names[0] == "" || q.Names[1] == "" || modeTable().excluded[id] {
				t.Fatal("incomplete or conflicting reference", id, q)
			}
		}
	})
	t.Run("ARAM-99 exclude every custom queue from the catalog and the unknown queue fallback", func(t *testing.T) {
		for _, id := range []int64{0, 3100, 3110, 3120, 3130, 3200, 3210, 3220, 3230, 3240, 3250, 3260, 3262, 3270, 3280} {
			if _, ok := QueueOf(id); ok || !IsCustomQueue(id) || ModeOf(id) != "" {
				t.Errorf("custom queue %d is selectable", id)
			}
		}
		for _, m := range ModeNames() {
			if m[0] == "custom" {
				t.Fatal("custom lobbies have a mode entry")
			}
		}
	})
}

func TestModeViews(t *testing.T) {
	head := strings.Split(sampleCSV, "\n")[0]
	t.Run("ARAM-100 filter legacy custom rows before encounters, year selection and social counts", func(t *testing.T) {
		src := head + ",queue\n" +
			"1,2026-03-08T10:00:00Z,self,22,3118,4005,0,0,0,0,0,0,0,0,0,0,0,2400\n" +
			"1,2026-03-08T10:00:00Z,enemy,35,3118,4005,0,0,0,0,0,0,0,0,0,0,0,3270\n" +
			"2,2026-04-04T10:00:00Z,self,35,3118,4005,0,0,0,0,0,0,0,0,0,0,0,3100\n" +
			"3,2027-01-03T10:00:00Z,self,35,3118,4005,0,0,0,0,0,0,0,0,0,0,0,0\n"
		games, err := readGames(strings.NewReader(src), 0)
		if err != nil || len(games) != 1 || games[0].gameID != 1 || games[0].encounters[35].Enemy != 0 {
			t.Fatal("custom rows affected year or encounters", err, games)
		}
		if _, err := readGames(strings.NewReader(src), 2027); err == nil {
			t.Fatal("generated a custom-only recap")
		}
		dir := t.TempDir()
		social := `{"Names":[{"name":"Rival"},{"name":"Friend","friend":true}],"Matches":{"1":{"a":[],"e":[0]},"2":{"a":[1],"e":[0]}}}`
		if err := os.WriteFile(filepath.Join(dir, "social.json"), []byte(social), 0600); err != nil {
			t.Fatal(err)
		}
		d := recap{Games: games}
		if err := d.readSocial(dir); err != nil || len(d.Contacts) != 0 || games[0].Roster == nil || len(games[0].Roster.Enemies) != 0 {
			t.Fatal("custom match introduced a friend or a repeat opponent", err)
		}
	})
	t.Run("ARAM-38 separate standings per mode, label queues and ignore excluded ones", func(t *testing.T) {
		var src strings.Builder
		src.WriteString(head + ",won,placement,queue\n")
		id := 900000000
		add := func(games, queue, wins int) {
			for i := range games {
				id++
				won := 0
				if i < wins {
					won = 1
				}
				fmt.Fprintf(&src, "%d,2026-05-04T20:10:00Z,self,68,3111,0,0,0,0,0,0,0,0,0,0,0,0,%d,0,%d\n", id, won, queue)
				fmt.Fprintf(&src, "%d,2026-05-04T20:10:00Z,enemy,22,3118,4005,0,0,0,0,0,0,0,0,0,0,0,,,%d\n", id, queue)
			}
		}
		add(21, 2400, 1)
		add(25, 440, 20)
		add(22, 3270, 22)
		add(3, 0, 0)
		add(2, 3140, 2)
		add(3, 1700, 0)
		games, err := readGames(strings.NewReader(src.String()), 0)
		if err != nil || len(games) != 49 {
			t.Fatal(err, len(games))
		}
		if _, ok := games[0].Stats["placement"]; ok {
			t.Fatal("zero is not a placement")
		}
		views := modeViews(games)
		if len(views) != 3 || views[0].Key != "ranked" || views[1].Key != "mayhem" || views[2].Key != "arena" {
			t.Fatal("wrong modes or order", views)
		}
		if views[0].Rankings.Enemy[0] != (standing{22, 25, 20}) || views[1].Rankings.Enemy[0] != (standing{22, 21, 1}) || views[2].Rankings.Enemy != nil {
			t.Fatal("standings mixed modes")
		}
		if views[0].Builds != nil || views[1].Builds[22].EnemyAP != 21 {
			t.Fatal("AP builds belong to the Howling Abyss")
		}
		dir := t.TempDir()
		for name, body := range map[string]string{"summary.json": `{"Region":"EUW1"}`, "players.csv": src.String()} {
			if err := os.WriteFile(filepath.Join(dir, name), []byte(body), 0600); err != nil {
				t.Fatal(err)
			}
		}
		path, err := Write(dir, 0)
		if err != nil {
			t.Fatal(err)
		}
		raw, err := os.ReadFile(path)
		if err != nil {
			t.Fatal(err)
		}
		html := string(raw)
		for _, want := range []string{`"Queues":{"1700":{"Names":["Arena",`, `"440":{"Names":["Ranked Flex",`, `"q":440`, "function switchMode("} {
			if !strings.Contains(html, want) {
				t.Fatal("missing", want)
			}
		}
		for _, bad := range []string{"__MODES__", `"q":3140`, `"q":3270`, `"q":0,`, `"Key":"custom"`, "900000001"} {
			if strings.Contains(html, bad) {
				t.Fatal("unexpected", bad)
			}
		}
	})
	t.Run("ARAM-38 exports without a queue column contain only Mayhem", func(t *testing.T) {
		games, err := readGames(strings.NewReader(sampleCSV), 0)
		if err != nil || games[0].Queue != 2400 || len(modeViews(games)) != 1 {
			t.Fatal(err)
		}
	})
}
