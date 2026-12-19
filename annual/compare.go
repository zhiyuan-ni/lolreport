package annual

import (
	"encoding/base64"
	"errors"
)

// One private export supplies the entire comparison. Each sibling keeps
// only its own matches, plus monthly aggregates from the other years.
type comparisonBook struct {
	Periods map[int]map[string]map[int]*comparisonMonth
	Modes   map[string]names
	Friends []string          `json:",omitempty"`
	Art     map[string]string `json:",omitempty"`
}

type comparisonRecord struct {
	Matches, Known, Wins int
}

type comparisonMetric struct {
	Total, Weight int64
	Count         int
}

type comparisonMonth struct {
	comparisonRecord
	Days, Timed, Covered, Together int
	Seconds                        int64
	Hours                          [6]int
	Weekdays                       [7]int
	Champions                      map[int]*comparisonRecord
	Partners                       map[int]*comparisonRecord    `json:",omitempty"`
	Metrics                        map[string]*comparisonMetric `json:",omitempty"`
	lastDay                        int
}

func (r *comparisonRecord) count(g match) {
	r.Matches++
	if win, ok := g.Stats["won"]; ok {
		r.Known++
		r.Wins += win
	}
}

func countAppearance(rows map[int]*comparisonRecord, id int, g match) {
	if rows[id] == nil {
		rows[id] = &comparisonRecord{}
	}
	rows[id].count(g)
}

func (m *comparisonMonth) metric(key string, total, weight int64) {
	if m.Metrics[key] == nil {
		m.Metrics[key] = &comparisonMetric{}
	}
	value := m.Metrics[key]
	value.Total += total
	value.Weight += weight
	value.Count++
}

func (m *comparisonMonth) add(g match, friends []int, arena bool) {
	m.count(g)
	// The input is sorted by actual start time in the Berlin calendar.
	if day := g.start.Day(); day != m.lastDay {
		m.Days++
		m.lastDay = day
	}
	m.Hours[g.Hour/4]++
	m.Weekdays[(int(g.start.Weekday())+6)%7]++
	if g.Champion > 0 {
		countAppearance(m.Champions, g.Champion, g)
	}
	if g.Roster != nil {
		m.Covered++
		if len(friends) > 0 {
			m.Together++
		}
		for _, ref := range friends {
			countAppearance(m.Partners, ref, g)
		}
	}
	s := g.Stats
	seconds := int64(s["seconds"])
	if seconds > 0 {
		m.Seconds += seconds
		m.Timed++
	}
	if arena && s["placement"] > 0 {
		m.metric("placement", int64(s["placement"]), 1)
	}
	// Match the eligible samples in analysis-facts.js. Aggregate numerators
	// and denominators before division, including deathless games.
	if seconds < 300 {
		return
	}
	kills, k := s["kills"]
	deaths, d := s["deaths"]
	assists, a := s["assists"]
	if k && d && a {
		m.metric("kda", int64(kills)+int64(assists), int64(deaths))
	}
	for _, key := range []string{"damage", "taken", "gold", "assists", "kills"} {
		if value, ok := s[key]; ok {
			m.metric(key, int64(value)*60, seconds)
		}
	}
}

// Joining by the snapshot index avoids collisions between equal names and
// between year-local contact indexes. Guest and rival indexes never join.
func (book *comparisonBook) addYear(d *recap, refs []int, indexes map[int]int) {
	profiles := make(map[string]map[int]*comparisonMonth)
	book.Periods[d.Year] = profiles
	for _, g := range d.Games {
		var friends []int
		if g.Roster != nil {
			for _, local := range g.Roster.Allies {
				ref := refs[local]
				id, ok := indexes[ref]
				if !ok {
					id = len(book.Friends)
					indexes[ref] = id
					book.Friends = append(book.Friends, d.Contacts[local].Name)
				}
				if d.ComparisonRefs == nil {
					d.ComparisonRefs = map[int]int{}
				}
				d.ComparisonRefs[id] = local
				friends = append(friends, id)
			}
		}
		mode := ModeOf(int64(g.Queue))
		month := int(g.start.Month())
		for _, key := range []string{"all", mode} {
			if profiles[key] == nil {
				profiles[key] = map[int]*comparisonMonth{}
			}
			if profiles[key][month] == nil {
				profiles[key][month] = &comparisonMonth{
					Champions: map[int]*comparisonRecord{}, Partners: map[int]*comparisonRecord{},
					Metrics: map[string]*comparisonMetric{},
				}
			}
			profiles[key][month].add(g, friends, key == "arena")
		}
	}
}

func splitReports(games []match, snapshot SocialSnapshot, requested []YearCount) ([]recap, error) {
	want := map[int]bool{}
	for _, entry := range requested {
		want[entry.Year] = true
	}
	var reports []recap
	for _, g := range games {
		year := g.start.Year()
		if len(want) > 0 && !want[year] {
			continue
		}
		if len(reports) == 0 || reports[len(reports)-1].Year != year {
			reports = append(reports, recap{Year: year})
		}
		last := &reports[len(reports)-1]
		last.Games = append(last.Games, g)
	}
	if len(reports) == 0 || len(reports) < len(want) {
		return nil, errors.New("no dated personal matches for this year")
	}
	if len(reports) == 1 {
		reports[0].applySocial(snapshot)
		return reports, nil
	}
	years := make([]YearCount, len(reports))
	book := &comparisonBook{Periods: map[int]map[string]map[int]*comparisonMonth{}, Modes: map[string]names{}}
	indexes := map[int]int{}
	for i := range reports {
		d := &reports[i]
		years[i] = YearCount{Year: d.Year, Matches: len(d.Games)}
		refs := d.applySocial(snapshot)
		book.addYear(d, refs, indexes)
		d.Comparison = book
		d.Years = years
	}
	for _, m := range modeTable().modes {
		for _, year := range years {
			if book.Periods[year.Year][m.Key] != nil {
				book.Modes[m.Key] = m.Names
				break
			}
		}
	}
	return reports, nil
}

// Extra splashes belong to the comparison only. Keep the year's Art map
// independent so an anonymous export cannot reveal picks from another year.
func (d *recap) loadComparisonArt() error {
	if d.Comparison == nil {
		return nil
	}
	private := *d.Comparison
	private.Art = map[string]string{}
	for _, profiles := range private.Periods {
		for _, month := range profiles["all"] {
			for id := range month.Champions {
				key := d.ChampionArt[id]
				if key == "" || d.Art[key] != "" || private.Art[key] != "" {
					continue
				}
				raw, err := assets.ReadFile("assets/images/" + key + ".webp")
				if err != nil {
					return err
				}
				private.Art[key] = base64.StdEncoding.EncodeToString(raw)
			}
		}
	}
	d.Comparison = &private
	return nil
}
