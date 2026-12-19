package annual

import (
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
)

// References index Names only within this snapshot. No account IDs or cache keys.
type Contact struct {
	Name   string `json:"name,omitempty"`
	Friend bool   `json:"friend,omitempty"`
}
type Roster struct {
	Allies  []int `json:"a"`
	Enemies []int `json:"e"`
	// One champion per friend in Allies order. Older snapshots have no picks.
	Picks []int `json:"c,omitempty"`
}
type SocialSnapshot struct {
	Names   []Contact
	Matches map[int64]Roster
	// Report-local repeat visitors only. Positive numbers indicate teammates, negative numbers opponents.
	Guests map[int64][]int `json:",omitempty"`
}

// Exclude missing or ambiguous rosters from the denominator, even for
// the no-friends metric. Re-index contacts after applying the year filter.
func (d *recap) readSocial(dir string) error {
	snapshot, err := loadSocial(dir)
	if err != nil {
		return err
	}
	d.applySocial(snapshot)
	return nil
}

func loadSocial(dir string) (SocialSnapshot, error) {
	var snapshot SocialSnapshot
	b, err := os.ReadFile(filepath.Join(dir, "social.json"))
	if errors.Is(err, os.ErrNotExist) {
		return snapshot, nil
	}
	if err != nil {
		return snapshot, err
	}
	if json.Unmarshal(b, &snapshot) != nil {
		return snapshot, errors.New("invalid social snapshot")
	}
	return snapshot, nil
}

// Return the original snapshot index for each local contact. Only verified
// allied friends can contribute to the cross-year comparison.
func (d *recap) applySocial(snapshot SocialSnapshot) []int {
	var refs []int
	counts := map[int]int{}
	for i, g := range d.Games {
		row, ok := snapshot.Matches[g.gameID]
		// Arena puts up to 17 opponents in one match.
		if !ok || row.Allies == nil || row.Enemies == nil || len(row.Allies) > 4 || len(row.Enemies) > 17 {
			continue
		}
		seen := map[int]bool{}
		valid := true
		for side, ids := range [][]int{row.Allies, row.Enemies} {
			for _, j := range ids {
				if j < 0 || j >= len(snapshot.Names) || seen[j] || (side == 0 && !snapshot.Names[j].Friend) {
					valid = false
					break
				}
				seen[j] = true
			}
		}
		if !valid {
			continue
		}
		if len(row.Picks) != len(row.Allies) {
			row.Picks = nil
		}
		for _, c := range row.Picks {
			if c <= 0 {
				row.Picks = nil
				break
			}
		}
		for _, j := range row.Enemies {
			counts[j]++
		}
		d.Games[i].Roster = &row
	}
	index := map[int]int{}
	for _, g := range d.Games {
		r := g.Roster
		if r == nil {
			continue
		}
		for _, list := range []*[]int{&r.Allies, &r.Enemies} {
			filtered := []int{}
			for _, j := range *list {
				person := snapshot.Names[j]
				if !person.Friend && counts[j] < 2 {
					continue
				}
				if _, ok := index[j]; !ok {
					index[j] = len(d.Contacts)
					d.Contacts = append(d.Contacts, person)
					refs = append(refs, j)
				}
				filtered = append(filtered, index[j])
			}
			*list = filtered
		}
	}
	d.readGuests(snapshot.Guests)
	return refs
}

// Validate each visit set before counting. Only games retained by readSocial
// may contribute. Nothing in the HTML can link visitors across report years.
func (d *recap) readGuests(visits map[int64][]int) {
	if len(visits) == 0 {
		return
	}
	counts := make(map[int]int)
	for i, g := range d.Games {
		row := visits[g.gameID]
		if g.Roster == nil || len(row) == 0 || len(row) > 21 {
			continue
		}
		seen := map[int]bool{}
		allies, enemies := len(g.Roster.Allies), 0
		// Non-friend opponents can also be present in the rival list.
		for _, j := range g.Roster.Enemies {
			if d.Contacts[j].Friend {
				enemies++
			}
		}
		for _, v := range row {
			if v == 0 || v < -(1<<31-1) || v > 1<<31-1 {
				break
			}
			if v < 0 {
				v = -v
				enemies++
			} else {
				allies++
			}
			seen[v] = true
		}
		if len(seen) != len(row) || allies > 4 || enemies > 17 {
			continue
		}
		for v := range seen {
			counts[v]++
		}
		d.Games[i].Guests = row
	}
	index := map[int]int{}
	for i, g := range d.Games {
		var kept []int
		for _, v := range g.Guests {
			side := 1
			if v < 0 {
				v, side = -v, -1
			}
			if counts[v] < 2 {
				continue
			}
			if index[v] == 0 {
				index[v] = len(index) + 1
			}
			kept = append(kept, side*index[v])
		}
		d.Games[i].Guests = kept
	}
}
