package annual

import (
	"encoding/json"
	"errors"
	"io"
)

// ReportOptions describes a single standalone report. Every included mode
// must belong to the requested year and have at least one personal match.
type ReportOptions struct {
	Year                       int
	Modes                      []string
	Edition, Privacy, Language string
}

func (o ReportOptions) Valid() bool {
	if o.Year < 1 || o.Year > 9999 || len(o.Modes) == 0 || len(o.Modes) > len(modeTable().modes) ||
		(o.Edition != "highlights" && o.Edition != "full") || (o.Privacy != "private" && o.Privacy != "anonymous") ||
		(o.Language != "zh" && o.Language != "en") {
		return false
	}
	valid := map[string]bool{}
	for _, mode := range modeTable().modes {
		valid[mode.Key] = true
	}
	for _, key := range o.Modes {
		if !valid[key] {
			return false
		}
		delete(valid, key)
	}
	return true
}

// BuildSelection consumes the same rows as a normal export entirely in memory.
// Filter before computing social links, rankings, art and other derived data.
func BuildSelection(dir, region string, rows io.Reader, snapshot *SocialSnapshot, o ReportOptions) (string, error) {
	if !o.Valid() || (region != "EUW1" && region != "EUN1") {
		return "", errors.New("invalid report selection")
	}
	games, err := readPlayerRows(rows, o.Year)
	if err != nil {
		return "", err
	}
	found := map[string]bool{}
	for _, key := range o.Modes {
		found[key] = false
	}
	d := recap{Year: o.Year, Region: region, Offline: true}
	for _, g := range games {
		mode := ModeOf(int64(g.Queue))
		if _, ok := found[mode]; ok {
			d.Games = append(d.Games, g)
			found[mode] = true
		}
	}
	for _, ok := range found {
		if !ok {
			return "", errors.New("no personal matches for a selected mode")
		}
	}
	if snapshot != nil {
		d.applySocial(*snapshot)
	}
	return d.writeHTML(dir, &o)
}

// Only this allowlist crosses the anonymous export boundary. Match IDs,
// minutes, names, region, sibling links and local asset paths stay private.
func (d *recap) anonymousPayload(o ReportOptions) ([]byte, error) {
	type sharedContact struct {
		Friend bool `json:"friend,omitempty"`
	}
	type sharedGame struct {
		Queue    int            `json:"q"`
		Date     string         `json:"date"`
		Hour     int            `json:"hour"`
		Champion int            `json:"c"`
		Items    []int          `json:"i"`
		Augments []int          `json:"a"`
		Roster   *Roster        `json:"r,omitempty"`
		Guests   []int          `json:"guests,omitempty"`
		Stats    map[string]int `json:"s,omitempty"`
	}
	games := make([]sharedGame, 0, len(d.Games))
	for _, g := range d.Games {
		games = append(games, sharedGame{g.Queue, g.Date, g.Hour, g.Champion, g.Items, g.Augments, g.Roster, g.Guests, g.Stats})
	}
	contacts := make([]sharedContact, len(d.Contacts))
	for i, p := range d.Contacts {
		contacts[i].Friend = p.Friend
	}
	payload := map[string]any{
		"Anonymous": true, "Year": d.Year, "Offline": d.Offline, "Language": o.Language, "Edition": o.Edition,
		"Games": games, "Contacts": contacts, "Modes": d.Modes, "Queues": d.Queues, "Catalog": d.Catalog,
		"Art": d.Art, "ChampionArt": d.ChampionArt, "ChampionModels": d.ChampionModels,
		"Collection": d.Collection, "Lab": d.Lab, "Roles": d.Roles, "Rankings": d.Rankings, "Builds": d.Builds,
	}
	if d.Simulated {
		payload["Simulated"] = true
	}
	return json.Marshal(payload)
}
