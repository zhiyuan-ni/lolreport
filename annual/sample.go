package annual

import (
	"errors"
	"math/rand/v2"
	"time"
)

// WriteSample exercises the normal viewer and anonymous projection with a
// reproducible fictional season. No player exports or model indexes are read.
func WriteSample(dir, language string) (string, error) {
	if language != "zh" && language != "en" {
		return "", errors.New("invalid sample language")
	}
	d := recap{Year: 2026, Simulated: true, Offline: true,
		Contacts: []Contact{{Friend: true}, {Friend: true}}}
	rng := rand.New(rand.NewPCG(55, 2026))
	heroes := []int{103, 103, 103, 103, 99, 99, 81, 22, 53, 89, 222, 201, 202, 126}
	queues := []int{420, 450, 450, 400, 2400, 420, 450, 2400}
	augments := []int{1238, 2129, 1341, 2024}
	for i := 95; i >= 0; i-- {
		when := time.Date(d.Year, time.Month(1+i/8), 1+2*(i%8), 14+rng.IntN(10), 0, 0, 0, time.UTC)
		g := match{Queue: queues[i%len(queues)], Champion: heroes[rng.IntN(len(heroes))],
			Date: when.Format(time.DateOnly), Hour: when.Hour(), start: when, gameID: int64(i + 1),
			Augments: []int{}, Items: []int{3020, 3089, 3157, 3135},
			Roster: &Roster{Allies: []int{}, Enemies: []int{}, Picks: []int{}},
			Stats: map[string]int{"seconds": 910 + rng.IntN(1080), "kills": rng.IntN(17),
				"deaths": 1 + rng.IntN(10), "assists": 4 + rng.IntN(24), "won": 0, "gold": 8300 + rng.IntN(8400),
				"damage": 5200 + rng.IntN(31000), "taken": 6800 + rng.IntN(21500),
				"quadras": 0, "pentas": 0, "topDamage": 0}}
		switch g.Champion {
		case 22, 81, 222, 202, 126:
			g.Items = []int{3006, 3031, 3036, 6672}
		case 53, 89, 201:
			g.Items = []int{3111, 3190, 3075, 3109}
		}
		if rng.IntN(100) < 55 {
			g.Stats["won"] = 1
		}
		if g.Queue == 2400 {
			g.Augments = []int{augments[rng.IntN(len(augments))]}
		}
		if i%3 == 0 {
			g.Roster.Allies, g.Roster.Picks = []int{0}, []int{267}
		}
		if i%7 == 0 {
			g.Roster.Allies = append(g.Roster.Allies, 1)
			g.Roster.Picks = append(g.Roster.Picks, 64)
		}
		if i == 74 {
			g.Champion, g.Items = 222, []int{3006, 3031, 3036, 6672}
			g.Stats["won"], g.Stats["kills"], g.Stats["damage"] = 1, 26, 52130
			g.Stats["pentas"], g.Stats["quadras"], g.Stats["topDamage"] = 1, 1, 1
		}
		d.Games = append(d.Games, g)
	}
	return d.writeHTML(dir, &ReportOptions{Year: d.Year, Language: language, Privacy: "anonymous"})
}
