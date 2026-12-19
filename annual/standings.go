package annual

import "sort"

// These counts always describe the report owner's results.
type standing struct {
	Champion int `json:"c"`
	Games    int `json:"n"`
	Wins     int `json:"w"`
}

type standings struct {
	EncounterMin, PersonalMin, BelowPercent int
	Enemy, Ally, Personal                   []standing
}

func championStandings(matches []match) standings {
	out := standings{EncounterMin: 20, PersonalMin: 10, BelowPercent: 45}
	type totals map[int]standing
	foes, partners, personal := totals{}, totals{}, totals{}
	for _, g := range matches {
		win, ok := g.Stats["won"]
		if !ok || (win != 0 && win != 1) {
			continue
		}
		add := func(table totals, id int) {
			row := table[id]
			row.Champion = id
			row.Games++
			row.Wins += win
			table[id] = row
		}
		if g.Champion > 0 {
			add(personal, g.Champion)
		}
		for id, sides := range g.encounters {
			if sides.Enemy > 0 {
				add(foes, id)
			}
			if sides.Ally > 0 {
				add(partners, id)
			}
		}
	}
	for _, row := range foes {
		if row.Games >= out.EncounterMin {
			out.Enemy = append(out.Enemy, row)
		}
	}
	for _, row := range partners {
		if row.Games >= out.EncounterMin {
			out.Ally = append(out.Ally, row)
		}
	}
	for _, row := range personal {
		if row.Games >= out.PersonalMin && row.Wins*100 < out.BelowPercent*row.Games {
			out.Personal = append(out.Personal, row)
		}
	}
	// Compare unrounded rates. Use sample size and then champion ID for stable ties.
	rank := func(rows []standing, high, byVolume bool) {
		sort.Slice(rows, func(i, j int) bool {
			a, b := rows[i], rows[j]
			if byVolume && a.Games != b.Games {
				return a.Games > b.Games
			}
			left, right := a.Wins*b.Games, b.Wins*a.Games
			if left != right {
				if high {
					return left > right
				}
				return left < right
			}
			if a.Games != b.Games {
				return a.Games > b.Games
			}
			return a.Champion < b.Champion
		})
	}
	rank(out.Enemy, false, false)
	rank(out.Ally, true, false)
	rank(out.Personal, false, true)
	return out
}
