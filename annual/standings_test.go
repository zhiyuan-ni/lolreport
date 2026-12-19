package annual

import (
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestChampionStandings(t *testing.T) {
	t.Run("ARAM-19 require known outcomes, rank from the owner's perspective and break ties", func(t *testing.T) {
		var matches []match
		add := func(id, games, wins int) {
			for i := 0; i < games; i++ {
				result := 0
				if i < wins {
					result = 1
				}
				matches = append(matches, match{Champion: id, Stats: map[string]int{"won": result},
					encounters: map[int]encounter{id + 100: {Ally: 1}, id + 200: {Enemy: 1}}})
			}
		}
		add(1, 20, 9) // Exactly 45 percent is outside the personal page.
		add(2, 20, 5)
		add(3, 24, 6)
		add(4, 19, 19)
		add(5, 10, 4)
		add(6, 9, 0)
		add(7, 20, 15)
		add(8, 20, 15)
		add(9, 21, 9)
		matches = append(matches, match{Champion: 6, encounters: map[int]encounter{104: {Ally: 1}, 204: {Enemy: 1}}})
		boards := championStandings(matches)
		check := func(rows []standing, ids ...int) {
			t.Helper()
			if len(rows) != len(ids) {
				t.Fatalf("expected %v, got %v", ids, rows)
			}
			for i, want := range ids {
				if rows[i].Champion != want {
					t.Fatalf("expected %v, got %v", ids, rows)
				}
			}
		}
		check(boards.Enemy, 203, 202, 209, 201, 207, 208)
		check(boards.Ally, 107, 108, 101, 109, 103, 102)
		check(boards.Personal, 3, 9, 2, 5)
		if boards.Enemy[0].Wins != 6 || boards.Ally[0].Wins != 15 {
			t.Fatal("inverted personal result")
		}
	})
	t.Run("ARAM-19 aggregate only the matched year and keep participant details private", func(t *testing.T) {
		var src strings.Builder
		src.WriteString(strings.Split(sampleCSV, "\n")[0] + ",won,kills\n")
		row := func(i, year int, role string, id int, result string) {
			values := "0,0"
			if role != "self" {
				values = "999991,999992"
			}
			fmt.Fprintf(&src, "%d,%d-04-04T20:10:00Z,%s,%d,%s,0,0,0,0,0,0,0,0,0,0,0,%s,52\n", 880000000+i, year, role, id, values, result)
		}
		for i := range 20 {
			row(i, 2026, "enemy", 12, "1")
			row(i, 2026, "self", 68, "0")
			row(i, 2026, "self", 68, "1")
			row(i, 2026, "enemy", 12, "1")
			row(i, 2026, "ally", 799, "1")
			row(i, 2026, "unknown", 38, "1")
			if i != 0 {
				row(i, 2026, "enemy", 999993, "1")
			}
		}
		row(30, 2025, "self", 68, "1")
		row(30, 2025, "enemy", 999993, "1")
		row(31, 2026, "enemy", 999993, "1")
		row(32, 2026, "self", 68, "")
		row(32, 2026, "enemy", 999993, "0")
		g, err := readGames(strings.NewReader(src.String()), 0)
		if err != nil {
			t.Fatal(err)
		}
		s := championStandings(g)
		if len(g) != 21 || len(s.Enemy) != 1 || len(s.Ally) != 1 || len(s.Personal) != 1 ||
			s.Enemy[0] != (standing{12, 20, 0}) || s.Ally[0] != (standing{799, 20, 0}) || s.Personal[0] != (standing{68, 20, 0}) {
			t.Fatal("incorrect coverage", s)
		}
		root := t.TempDir()
		for name, body := range map[string]string{"summary.json": `{"Region":"EUW1"}`, "players.csv": src.String()} {
			if e := os.WriteFile(filepath.Join(root, name), []byte(body), 0600); e != nil {
				t.Fatal(e)
			}
		}
		path, e := Write(root, 0)
		if e != nil {
			t.Fatal(e)
		}
		b, e := os.ReadFile(path)
		if e != nil {
			t.Fatal(e)
		}
		html := string(b)
		for _, bad := range []string{"999991", "999992", "999993", "880000000", `"encounters"`, "__CHAPTERS__"} {
			if strings.Contains(html, bad) {
				t.Fatal("unexpected data", bad)
			}
		}
		for _, part := range []string{`"Enemy":[{"c":12,"n":20,"w":0}]`, `"c799":["Ambessa"`, `"c12":["Alistar"`, `"Personal":[{"c":68,"n":20,"w":0}]`} {
			if !strings.Contains(html, part) {
				t.Fatal("missing", part)
			}
		}
	})
}
func TestChapterControls(t *testing.T) {
	t.Run("ARAM-20 directory and independent match records work with legacy data", func(t *testing.T) {
		root := t.TempDir()
		for name, s := range map[string]string{"summary.json": `{"Region":"EUN1"}`, "players.csv": sampleCSV} {
			if err := os.WriteFile(filepath.Join(root, name), []byte(s), 0600); err != nil {
				t.Fatal(err)
			}
		}
		path, err := Write(root, 0)
		if err != nil {
			t.Fatal(err)
		}
		b, err := os.ReadFile(path)
		if err != nil {
			t.Fatal(err)
		}
		for _, v := range []string{`id="guide"`, "data-contents", "data-destination", "data-metric", "recordMinSeconds = 300", `"Ally":null,"Personal":null`} {
			if !strings.Contains(string(b), v) {
				t.Fatal("missing chapter component", v)
			}
		}
	})
}
