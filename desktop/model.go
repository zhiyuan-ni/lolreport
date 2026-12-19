package desktop

import (
	"aramreport/probe/annual"
	"encoding/json"
	"errors"
	"fmt"
	"strconv"
	"strings"
	"time"
)

func obj(raw any) object { m, _ := raw.(object); return m }
func number(v any) int64 {
	var s string
	switch x := v.(type) {
	case json.Number:
		s = x.String()
	case string:
		s = x
	case int:
		return int64(x)
	case int64:
		return x
	default:
		return -1
	}
	n, e := strconv.ParseInt(s, 10, 64)
	if e != nil || n < 0 {
		return -1
	}
	return n
}
func pick(a, b object, key string) int64 {
	if n := number(a[key]); n >= 0 {
		return n
	}
	return number(b[key])
}
func parseID(raw any, region string) (int64, bool) {
	if m := obj(raw); m != nil {
		if p, _ := m["platformId"].(string); p != "" && platform(p) != region {
			return -1, true
		}
		raw = m["gameId"]
	}
	if s, ok := raw.(string); ok {
		if prefix, id, found := strings.Cut(s, "_"); found {
			if platform(prefix) != region {
				return -1, true
			}
			raw = id
		}
	}
	return number(raw), false
}

type player struct {
	Link                        string `json:",omitempty"`
	Participant, Team, Champion int64
	Role                        string
	Items                       [7]int64
	Augments                    [6]int64
}
type game struct {
	ID, Queue, Start int64
	Players          []player
	Personal         *combatStats `json:",omitempty"`
	SummaryData      *summaryData `json:",omitempty"`
	// Set after one complete attempt to link the roster. Some matches, such as
	// those with bots, can never be linked and must not be fetched every time.
	RosterChecked bool `json:",omitempty"`
}

// Only retain the owner's performance. A negative value denotes unavailable data.
type combatStats struct {
	Seconds, Won, Kills, Deaths, Assists, Damage, Taken, Pentas, Quadras, Gold, Spree, TopDamage int64
	// Arena only. Zero means the match has no placement.
	Placement int64 `json:",omitempty"`
}

// Keep the column order shared by the private CSV reader and writer.
var combatColumns = []string{"seconds", "won", "kills", "deaths", "assists", "damage", "taken", "pentas", "quadras", "gold", "spree", "topDamage", "placement"}

func (s *combatStats) fields() []*int64 {
	return []*int64{&s.Seconds, &s.Won, &s.Kills, &s.Deaths, &s.Assists, &s.Damage, &s.Taken, &s.Pentas, &s.Quadras, &s.Gold, &s.Spree, &s.TopDamage, &s.Placement}
}

func outcome(row, stats object) int64 {
	for _, m := range []object{stats, row} {
		switch m["win"] {
		case true, "true", "Win":
			return 1
		case false, "false", "Fail":
			return 0
		}
	}
	return -1
}

// The classic coverage checks apply to one queue and its ten players.
const mayhemQueue = 2400

func (g game) selfRows() int {
	n := 0
	for _, p := range g.Players {
		if p.Role == "self" {
			n++
		}
	}
	return n
}

// The list or the detail may identify a custom lobby even when its queue
// is shared with matchmaking or is newer than our queue catalog.
func customLobby(row object) bool {
	for _, m := range []object{row, obj(row["info"])} {
		if m == nil {
			continue
		}
		if annual.IsCustomQueue(number(m["queueId"])) || m["isCustomGame"] == true || m["isCustom"] == true {
			return true
		}
		for _, field := range []string{"gameType", "gameMode", "queueType"} {
			value, _ := m[field].(string)
			switch strings.ToUpper(strings.TrimSpace(value)) {
			case "CUSTOM", "CUSTOM_GAME", "CUSTOMGAME":
				return true
			}
		}
	}
	return false
}

// Only cooperative modes can have no opponents.
func (g game) recapped() bool {
	mode := annual.ModeOf(g.Queue)
	if mode == "" || g.selfRows() != 1 {
		return false
	}
	if mode == "bots" {
		return true
	}
	for _, p := range g.Players {
		if p.Role == "enemy" {
			return true
		}
	}
	return false
}

// Team sizes vary by mode. Mayhem matchmaking always has ten players.
func fullRoster(queue int64, players int) bool {
	if queue == mayhemQueue {
		return players == 10
	}
	return players >= 2
}

func (g game) date() string {
	if g.Start <= 0 {
		return ""
	}
	return time.UnixMilli(g.Start).UTC().Format(time.RFC3339)
}
func analyze(raw any, id int64, region, owner string) (game, error) {
	m := obj(raw)
	custom := customLobby(m)
	if info := obj(m["info"]); info != nil {
		m = info
	}
	gid, foreign := parseID(m, region)
	queue := number(m["queueId"])
	if foreign || gid != id || (queue < 0 && !custom) {
		return game{}, errors.New("unexpected match ID, region or queue in match details")
	}
	if custom {
		// Queue zero marks a custom lobby in old and new caches. Keep no roster,
		// date or combat data, including for a tagged game on queue 2400.
		return game{ID: gid, Queue: 0}, nil
	}
	g := game{ID: gid, Queue: queue, Start: number(m["gameStartTimestamp"])}
	if g.Start <= 0 {
		g.Start = number(m["gameCreation"])
	}
	if g.Start > 0 && g.Start < 100000000000 {
		g.Start *= 1000
	}
	if annual.ModeOf(g.Queue) == "" {
		return g, nil
	}
	identities, _ := m["participantIdentities"].([]any)
	ids := map[int64]string{}
	for _, v := range identities {
		row := obj(v)
		key := number(row["participantId"])
		if key > 0 {
			ids[key], _ = obj(row["player"])["puuid"].(string)
		}
	}
	participants, _ := m["participants"].([]any)
	myTeam := int64(-1)
	seen := map[int64]bool{}
	maxDamage, complete := int64(-1), fullRoster(g.Queue, len(participants))
	for _, v := range participants {
		row := obj(v)
		stats := obj(row["stats"])
		p := player{Participant: number(row["participantId"]), Team: pick(row, stats, "teamId"), Champion: pick(row, stats, "championId"), Role: "unknown"}
		if p.Participant > 0 && seen[p.Participant] {
			return game{}, errors.New("duplicate participant ID")
		}
		seen[p.Participant] = true
		// Arena splits both sides into small teams that also fight each other.
		if team := pick(stats, row, "playerSubteamId"); team > 0 {
			p.Team = team
		}
		damage := pick(stats, row, "totalDamageDealtToChampions")
		complete = complete && damage >= 0
		maxDamage = max(maxDamage, damage)
		if row["puuid"] == owner || ids[p.Participant] == owner {
			p.Role = "self"
			myTeam = p.Team
			seconds := number(m["gameDuration"])
			if seconds >= 100000 {
				seconds /= 1000
			}
			if seconds <= 0 {
				seconds = -1
			}
			g.Personal = &combatStats{
				Seconds: seconds, Won: outcome(row, stats),
				Kills: pick(stats, row, "kills"), Deaths: pick(stats, row, "deaths"), Assists: pick(stats, row, "assists"),
				Damage: damage, Taken: pick(stats, row, "totalDamageTaken"),
				Pentas: pick(stats, row, "pentaKills"), Quadras: pick(stats, row, "quadraKills"),
				Gold: pick(stats, row, "goldEarned"), Spree: pick(stats, row, "largestKillingSpree"), TopDamage: -1,
				Placement: max(0, pick(stats, row, "subteamPlacement")),
			}
		}
		for i := range p.Items {
			p.Items[i] = pick(stats, row, fmt.Sprintf("item%d", i))
		}
		for i := range p.Augments {
			p.Augments[i] = pick(stats, row, fmt.Sprintf("playerAugment%d", i+1))
		}
		g.Players = append(g.Players, p)
	}
	if complete && g.Personal != nil && maxDamage > 0 {
		g.Personal.TopDamage = 0
		if g.Personal.Damage == maxDamage {
			g.Personal.TopDamage = 1
		}
	}
	for i, p := range g.Players {
		if p.Role == "self" || myTeam <= 0 || p.Team <= 0 {
			continue
		}
		if p.Team == myTeam {
			g.Players[i].Role = "ally"
		} else {
			g.Players[i].Role = "enemy"
		}
	}
	return g, nil
}

type slotCounts struct{ Returned, Positive int }

func (s *slotCounts) count(value int64) {
	if value >= 0 {
		s.Returned++
	}
	if value > 0 {
		s.Positive++
	}
}

type coverage struct {
	Items                                                                                                               [7]slotCounts
	Augments                                                                                                            [6]slotCounts
	Players, ItemFields, AugmentFields, ItemsPositive, AugmentsPositive, BothPositive, FourAugmentFields, AllItemFields int
}

func has(a []int64, threshold int64) bool {
	for _, v := range a {
		if v >= threshold {
			return true
		}
	}
	return false
}
func (c *coverage) add(p player) {
	c.Players++
	for i, n := range p.Items {
		c.Items[i].count(n)
	}
	for i, n := range p.Augments {
		c.Augments[i].count(n)
	}
	if has(p.Items[:], 0) {
		c.ItemFields++
	}
	if has(p.Augments[:], 0) {
		c.AugmentFields++
	}
	items, aug := has(p.Items[:6], 1), has(p.Augments[:], 1)
	if items {
		c.ItemsPositive++
	}
	if aug {
		c.AugmentsPositive++
	}
	if items && aug {
		c.BothPositive++
	}
	if allPresent(p.Items[:]) {
		c.AllItemFields++
	}
	if allPresent(p.Augments[:4]) {
		c.FourAugmentFields++
	}
}
func allPresent(a []int64) bool {
	for _, n := range a {
		if n < 0 {
			return false
		}
	}
	return true
}

type source struct {
	Pages, UniqueIDs, Foreign, Invalid, Listed2400, Confirmed2400 int
	Stop                                                          string
}

func (s source) incomplete() bool {
	if s.Invalid > 0 {
		return true
	}
	switch s.Stop {
	case "short page", "empty page", "repeated page with no new IDs", "not selected", "simulated data":
		return false
	default:
		return true
	}
}

type summary struct {
	History                                                                                             *historyStats    `json:",omitempty"`
	Collection                                                                                          *collectionStats `json:",omitempty"`
	Automatic                                                                                           bool             `json:",omitempty"`
	Version                                                                                             string
	SGPDiagnostics                                                                                      *sgpDiagnostics `json:",omitempty"`
	GameLogs                                                                                            *logSummary     `json:",omitempty"`
	TenBaseSlots                                                                                        int
	Region                                                                                              string
	LCU, SGP                                                                                            source
	UniqueIDs, Checked, CacheHits, Details, Failed, Pending, OtherQueues, Mayhem, SGPExtraMayhem        int
	Matches                                                                                             int
	Modes                                                                                               map[string]int `json:",omitempty"`
	EarliestUTC, LatestUTC                                                                              string
	TenPlayers, TenItemFields, TenAugmentFields, TenItemsPositive, TenAugmentsPositive, TenBothPositive int
	Totals                                                                                              coverage
	ByRole                                                                                              map[string]*coverage
	Errors                                                                                              map[string]int
	Stop                                                                                                string
}

func (s *summary) add(g game, lcu, sgp bool) {
	if annual.IsCustomQueue(g.Queue) {
		return
	}
	s.Details++
	if g.recapped() {
		s.Matches++
		s.Modes[annual.ModeOf(g.Queue)]++
	} else if g.Queue != mayhemQueue {
		s.OtherQueues++
		return
	}
	if t := g.date(); t != "" {
		if s.EarliestUTC == "" || s.EarliestUTC > t {
			s.EarliestUTC = t
		}
		if s.LatestUTC < t {
			s.LatestUTC = t
		}
	}
	if g.Queue != mayhemQueue {
		return
	}
	s.Mayhem++
	if lcu {
		s.LCU.Confirmed2400++
	}
	if sgp {
		s.SGP.Confirmed2400++
		if !lcu {
			s.SGPExtraMayhem++
		}
	}
	var group coverage
	for _, p := range g.Players {
		group.add(p)
		s.Totals.add(p)
		if s.ByRole[p.Role] == nil {
			s.ByRole[p.Role] = &coverage{}
		}
		s.ByRole[p.Role].add(p)
	}
	if group.Players != 10 {
		return
	}
	s.TenPlayers++
	if group.AllItemFields == 10 && group.FourAugmentFields == 10 {
		s.TenBaseSlots++
	}
	if group.ItemFields == 10 {
		s.TenItemFields++
	}
	if group.AugmentFields == 10 {
		s.TenAugmentFields++
	}
	if group.ItemsPositive == 10 {
		s.TenItemsPositive++
	}
	if group.AugmentsPositive == 10 {
		s.TenAugmentsPositive++
	}
	if group.BothPositive == 10 {
		s.TenBothPositive++
	}
}
