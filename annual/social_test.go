package annual

import (
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestSocialYear(t *testing.T) {
	t.Run("ARAM-25 keep the selected year and reject ambiguous contact references", func(t *testing.T) {
		dir := t.TempDir()
		snap := SocialSnapshot{Names: []Contact{{"FriendName", true}, {"RivalName", false}, {"OtherYear", true}, {"NeverRepeated", false}}, Matches: map[int64]Roster{
			11223344: {[]int{0}, []int{1, 3}, []int{81}},
			11223345: {[]int{}, []int{0, 1}, nil},
			11223346: {[]int{2}, []int{3}, nil},
			11223347: {[]int{0}, []int{0}, nil},
			11223348: {[]int{42}, []int{}, nil},
		}}
		b, _ := json.Marshal(snap)
		if e := os.WriteFile(filepath.Join(dir, "social.json"), b, 0600); e != nil {
			t.Fatal(e)
		}
		d := recap{Games: []match{{gameID: 11223344}, {gameID: 11223345}, {gameID: 11223347}, {gameID: 11223348}, {gameID: 11223349}}}
		if e := d.readSocial(dir); e != nil {
			t.Fatal(e)
		}
		if len(d.Contacts) != 2 || len(d.Games[0].Roster.Enemies) != 1 || len(d.Games[1].Roster.Enemies) != 2 || d.Games[2].Roster != nil || d.Games[3].Roster != nil || d.Games[4].Roster != nil {
			t.Fatal("wrong year, opponent count or denominator")
		}
		output, _ := json.Marshal(d)
		for _, bad := range []string{"OtherYear", "NeverRepeated", "11223344"} {
			if strings.Contains(string(output), bad) {
				t.Fatal("out of scope data")
			}
		}
	})
	t.Run("ARAM-27 align picks to re-indexed friends and keep incomplete legacy rosters usable", func(t *testing.T) {
		dir := t.TempDir()
		snap := SocialSnapshot{Names: []Contact{{"Unused", true}, {"A", true}, {"B", true}}, Matches: map[int64]Roster{
			1: {[]int{2, 1}, []int{}, []int{81, 32}},
			2: {[]int{1}, []int{}, nil},
			3: {[]int{1, 2}, []int{}, []int{81}},
			4: {[]int{1, 2}, []int{}, []int{0, 32}},
		}}
		b, err := json.Marshal(snap)
		if err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(filepath.Join(dir, "social.json"), b, 0600); err != nil {
			t.Fatal(err)
		}
		d := recap{Games: []match{{gameID: 1}, {gameID: 2}, {gameID: 3}, {gameID: 4}}}
		if err := d.readSocial(dir); err != nil {
			t.Fatal(err)
		}
		r := d.Games[0].Roster
		if r == nil || len(r.Picks) != 2 || r.Picks[0] != 81 || r.Picks[1] != 32 || d.Contacts[r.Allies[0]].Name != "B" || d.Contacts[r.Allies[1]].Name != "A" {
			t.Fatal("champions no longer match their friends")
		}
		for _, g := range d.Games[1:] {
			if g.Roster == nil || len(g.Roster.Picks) != 0 {
				t.Fatal("missing or ambiguous champion pair")
			}
		}
	})
}

func TestGalleryVisitors(t *testing.T) {
	t.Run("ARAM-161 year-local renumbering rejects incomplete, ambiguous and out-of-scope encounters", func(t *testing.T) {
		dir := t.TempDir()
		snap := SocialSnapshot{
			Matches: map[int64]Roster{},
			Guests: map[int64][]int{
				1: {52391, -4289, 6328, 101},
				2: {4289, -52391},
				3: {52391, -52391},
				4: {6328},
				5: {52391, 0},
				6: {101, 4289},
				7: {52391, 1, 2, 3, 4},
				8: {-1 << 31},
			},
		}
		var d recap
		for i := int64(1); i <= 8; i++ {
			if i != 4 {
				snap.Matches[i] = Roster{Allies: []int{}, Enemies: []int{}}
			}
			if i != 6 {
				d.Games = append(d.Games, match{gameID: i})
			}
		}
		b, err := json.Marshal(snap)
		if err != nil {
			t.Fatal(err)
		}
		if err = os.WriteFile(filepath.Join(dir, "social.json"), b, 0600); err != nil {
			t.Fatal(err)
		}
		if err = d.readSocial(dir); err != nil {
			t.Fatal(err)
		}
		for i, g := range d.Games {
			want := "null"
			switch i {
			case 0:
				want = "[1,-2]"
			case 1:
				want = "[2,-1]"
			}
			got, _ := json.Marshal(g.Guests)
			if string(got) != want {
				t.Fatalf("game %d visitors = %s, want %s", g.gameID, got, want)
			}
		}
	})
}
