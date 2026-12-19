package annual

import (
	"bytes"
	"encoding/json"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"
	"time"
)

func TestComparisonYears(t *testing.T) {
	t.Run("ARAM-171 use only dated personal matches and actual supported years", func(t *testing.T) {
		records := strings.TrimSpace(sampleCSV) + "\n918271882,2024-06-01T14:00:00Z,self,22,3111,,,,,,0,0,0,0,0,0,0\n"
		records = strings.ReplaceAll(strings.TrimSuffix(records, "\n"), "\n", ",450\n") + ",3100\n"
		records = strings.Replace(records, "playerAugment6,450", "playerAugment6,queue", 1)
		games, err := readPlayerRows(strings.NewReader(records), 0)
		if err != nil || len(games) != 3 {
			t.Fatal(err, len(games))
		}
		reports, err := splitReports(games, SocialSnapshot{}, nil)
		if err != nil || len(reports) != 2 {
			t.Fatal(err, len(reports))
		}
		want := []YearCount{{2026, 2}, {2025, 1}}
		for i, d := range reports {
			if !reflect.DeepEqual(d.Years, want) || d.Year != want[i].Year || len(d.Games) != want[i].Matches {
				t.Fatal(d.Years, d.Year, len(d.Games))
			}
			book := d.Comparison
			if len(book.Periods) != 2 || len(book.Modes) != 1 || book.Periods[2026]["aram"][1].Champions[126].Matches != 1 ||
				book.Periods[2026]["all"][7].Hours[0] != 1 || len(book.Friends) != 0 {
				t.Fatal("incorrect month, queue, champion or private contact")
			}
		}
		single, err := splitReports(games, SocialSnapshot{}, []YearCount{{2025, 999}})
		if err != nil || len(single) != 1 || single[0].Comparison != nil || single[0].Years != nil || len(single[0].Games) != 1 {
			t.Fatal("single year unexpectedly includes another year", err)
		}
		if _, err := splitReports(games, SocialSnapshot{}, []YearCount{{2026, 2}, {2024, 1}}); err == nil {
			t.Fatal("accepted a missing year")
		}
	})
	t.Run("ARAM-172 preserve eligible denominators, distinct days and modes", func(t *testing.T) {
		games := []match{
			{start: time.Date(2026, 3, 3, 23, 0, 0, 0, time.UTC), Hour: 23, Queue: 1700, Champion: 22,
				Stats: map[string]int{"seconds": 300, "won": 0, "kills": 4, "assists": 3, "deaths": 0, "damage": 1500, "placement": 6}},
			{start: time.Date(2026, 3, 3, 9, 0, 0, 0, time.UTC), Hour: 9, Queue: 1700, Champion: 22,
				Stats: map[string]int{"seconds": 299, "won": 1, "kills": 90, "damage": 200000, "placement": 1}},
			{start: time.Date(2026, 3, 2, 4, 0, 0, 0, time.UTC), Hour: 4, Queue: 450, Champion: 22,
				Stats: map[string]int{"seconds": 600, "damage": 0, "placement": 3}},
			{start: time.Date(2026, 3, 2, 0, 0, 0, 0, time.UTC), Queue: 999999, Champion: 77},
			{start: time.Date(2023, 1, 1, 0, 0, 0, 0, time.UTC), Queue: 450, Champion: 22},
		}
		reports, err := splitReports(games, SocialSnapshot{}, nil)
		if err != nil {
			t.Fatal(err)
		}
		modes := reports[0].Comparison.Periods[2026]
		m := modes["all"][3]
		if m.Matches != 4 || m.Days != 2 || m.Timed != 3 || m.Seconds != 1199 ||
			m.Known != 2 || m.Wins != 1 || m.Weekdays[0] != 2 || m.Hours[5] != 1 ||
			m.Champions[22].Matches != 3 || *m.Metrics["damage"] != (comparisonMetric{90000, 900, 2}) ||
			*m.Metrics["kda"] != (comparisonMetric{7, 0, 1}) || m.Metrics["placement"] != nil ||
			*modes["arena"][3].Metrics["placement"] != (comparisonMetric{7, 2, 2}) ||
			modes["other"][3].Matches != 1 || modes["other"][3].Metrics["kda"] != nil {
			t.Fatal("bad totals", m)
		}
	})
}

func TestComparisonFriends(t *testing.T) {
	t.Run("ARAM-173 join verified allies by snapshot index across local reindexing", func(t *testing.T) {
		var games []match
		for id, year := range []int{2026, 2026, 2026, 2024, 2024, 2024} {
			games = append(games, match{gameID: int64(id + 1), Queue: 420, start: time.Date(year, 1, 9-id, 0, 0, 0, 0, time.UTC)})
		}
		friend := Contact{Name: "Twin", Friend: true}
		snapshot := SocialSnapshot{Names: []Contact{friend, friend, {Name: "Rival"}, {Name: "Opponent", Friend: true}},
			Matches: map[int64]Roster{
				1: {Allies: []int{1, 0}, Enemies: []int{2, 3}},
				2: {Allies: []int{0}, Enemies: []int{2}},
				3: {Allies: []int{0, 0}, Enemies: []int{}},
				4: {Allies: []int{0}, Enemies: []int{}},
				5: {Allies: []int{}, Enemies: []int{3}},
				6: {Allies: []int{2}, Enemies: []int{}},
			}, Guests: map[int64][]int{1: {14}, 2: {14}, 4: {14}, 5: {14}}}
		reports, err := splitReports(games, snapshot, nil)
		if err != nil {
			t.Fatal(err)
		}
		latest, earlier := reports[0], reports[1]
		book := latest.Comparison
		a, b := book.Periods[2026]["all"][1], book.Periods[2024]["all"][1]
		if !reflect.DeepEqual(book.Friends, []string{"Twin", "Twin"}) || a.Together != 2 || b.Together != 1 ||
			a.Covered != 2 || b.Covered != 2 || a.Partners[1].Matches != 2 || b.Partners[1].Matches != 1 ||
			len(b.Partners) != 1 || !reflect.DeepEqual(latest.ComparisonRefs, map[int]int{0: 0, 1: 1}) ||
			!reflect.DeepEqual(earlier.ComparisonRefs, map[int]int{1: 0}) || earlier.Games[0].Roster.Allies[0] != 0 {
			t.Fatal("friend match crossed identities or included an ambiguous roster")
		}
	})
}

func TestComparisonFiles(t *testing.T) {
	t.Run("ARAM-176 private sibling files carry aggregates with separate art and local evidence", func(t *testing.T) {
		dir := t.TempDir()
		for file, body := range map[string]string{
			"summary.json": `{"Region":"EUN1"}`,
			"players.csv":  strings.Replace(sampleCSV, "self,111,3111", "self,103,3111", 1),
		} {
			if err := os.WriteFile(filepath.Join(dir, file), []byte(body), 0600); err != nil {
				t.Fatal(err)
			}
		}
		out, err := Build(dir, 0, true)
		if err != nil || filepath.Base(out) != "LOLReport-2026-offline.html" {
			t.Fatal(out, err)
		}
		read := func(file string) recap {
			t.Helper()
			raw, err := os.ReadFile(filepath.Join(dir, file))
			if err != nil {
				t.Fatal(err)
			}
			_, tail, found := bytes.Cut(raw, []byte(`<script id="data" type="application/json">`))
			payload, _, end := bytes.Cut(tail, []byte("</script>"))
			var d recap
			if !found || !end || json.Unmarshal(payload, &d) != nil || bytes.Contains(raw, []byte("__COMPARE")) ||
				!bytes.Contains(raw, []byte(`id="compare"`)) || !bytes.Contains(raw, []byte("function openComparison(")) ||
				bytes.Contains(payload, []byte("91827183")) {
				t.Fatal("invalid viewer, unexpanded template or game identifier in payload")
			}
			return d
		}
		a, b := read("LOLReport-2026-offline.html"), read("LOLReport-2025-offline.html")
		if !a.Offline || a.Comparison == nil || b.Comparison == nil || len(a.Games) != 2 || len(b.Games) != 1 ||
			!reflect.DeepEqual(a.Comparison.Periods, b.Comparison.Periods) ||
			a.Art["Ahri"] != "" || a.Comparison.Art["Ahri"] == "" || b.Art["Ahri"] == "" {
			t.Fatal("unexpected year data or misplaced private art")
		}
		if _, err := Build(dir, 2026, false); err != nil {
			t.Fatal(err)
		}
		only := read("LOLReport-2026.html")
		if only.Comparison != nil || only.Years != nil || only.ComparisonRefs != nil || only.Art["Ahri"] != "" {
			t.Fatal("explicit single year contains other years")
		}
	})
}
