package desktop

import (
	"aramreport/probe/annual"
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"strings"
	"unicode"
)

// Only the profile-scoped link is cached. Display names stay in memory until
// the private recap is written. Never use a nickname as a matching key.
type socialRoster struct {
	friends    map[string]string
	names      map[string]string
	profileDir string
}

func accountLink(owner, id string) string {
	if !safeID.MatchString(id) || strings.Trim(id, "0-") == "" || owner == "" || id == owner {
		return ""
	}
	mac := hmac.New(sha256.New, []byte(owner))
	mac.Write([]byte("AramReport/roster/v1/" + id))
	return hex.EncodeToString(mac.Sum(nil)[:16])
}

func gameName(row object) string {
	name, _ := row["gameName"].(string)
	if name == "" {
		name, _ = row["riotIdGameName"].(string)
	}
	name = strings.TrimSpace(name)
	if len([]rune(name)) > 32 || strings.IndexFunc(name, unicode.IsControl) >= 0 {
		return ""
	}
	return name
}

func (c *client) readFriends(ctx context.Context) (*socialRoster, error) {
	raw, err := c.get(ctx, "/lol-chat/v1/friends")
	if err != nil {
		return nil, err
	}
	return parseFriends(raw, c.owner)
}
func parseFriends(raw any, owner string) (*socialRoster, error) {
	rows, ok := raw.([]any)
	if !ok || len(rows) == 0 {
		return nil, errors.New("friend list unavailable or empty")
	}
	s := &socialRoster{friends: map[string]string{}, names: map[string]string{}}
	for _, v := range rows {
		f := obj(v)
		relation, _ := f["relationshipOnRiot"].(string)
		if !strings.EqualFold(relation, "friend") {
			continue
		}
		id, _ := f["puuid"].(string)
		key := accountLink(owner, id)
		if key == "" {
			return nil, errors.New("incomplete friend list")
		}
		s.friends[key] = gameName(f)
	}
	if len(s.friends) == 0 {
		return nil, errors.New("no confirmed friend relationships")
	}
	return s, nil
}

func linkedRoster(g game) bool {
	mode := annual.ModeOf(g.Queue)
	if mode == "" || !fullRoster(g.Queue, len(g.Players)) {
		return false
	}
	a, b, self := 0, 0, 0
	seen := map[string]bool{}
	for _, p := range g.Players {
		switch p.Role {
		case "self":
			self++
			continue
		case "ally":
			a++
		case "enemy":
			// Bots have no account. They never enter the social statistics.
			if p.Link == "" && mode == "bots" {
				continue
			}
			b++
		default:
			return false
		}
		if len(p.Link) != 32 || seen[p.Link] {
			return false
		}
		seen[p.Link] = true
	}
	if g.Queue == mayhemQueue {
		return self == 1 && a == 4 && b == 5
	}
	return self == 1 && a+b > 0
}

// Only complete, unambiguous rosters may enter social statistics.
func (s *socialRoster) attach(g *game, raw any, owner string) bool {
	if s == nil || annual.ModeOf(g.Queue) == "" || !fullRoster(g.Queue, len(g.Players)) {
		return false
	}
	m := obj(raw)
	if info := obj(m["info"]); info != nil {
		m = info
	}
	ids := map[int64]string{}
	names := map[int64]string{}
	for _, k := range []string{"participantIdentities", "participants"} {
		rows, _ := m[k].([]any)
		for _, v := range rows {
			row := obj(v)
			n := number(row["participantId"])
			if k == "participantIdentities" {
				row = obj(row["player"])
			}
			if uid, _ := row["puuid"].(string); uid != "" {
				if ids[n] != "" && ids[n] != uid {
					return false
				}
				ids[n] = uid
			}
			if name := gameName(row); name != "" {
				names[n] = name
			}
		}
	}
	tmp := *g
	tmp.Players = append([]player(nil), g.Players...)
	for i, p := range tmp.Players {
		if p.Participant <= 0 {
			return false
		}
		if p.Role == "self" && ids[p.Participant] != owner {
			return false
		}
		tmp.Players[i].Link = accountLink(owner, ids[p.Participant])
	}
	if !linkedRoster(tmp) {
		return false
	}
	for _, p := range tmp.Players {
		if p.Role == "enemy" && p.Link != "" && s.names[p.Link] == "" && names[p.Participant] != "" {
			s.names[p.Link] = names[p.Participant]
		}
	}
	*g = tmp
	return true
}

// For cached games the friend list supplies current names. Look up one
// representative game per remaining repeat opponent, never the full roster
// history again. Missing names fall back to aliases.
func (s *socialRoster) resolveRivals(ctx context.Context, c *client, games []game) (requests int) {
	counts := map[string]int{}
	for _, g := range games {
		if !linkedRoster(g) {
			continue
		}
		for _, p := range g.Players {
			if _, friend := s.friends[p.Link]; p.Role == "enemy" && p.Link != "" && !friend && s.names[p.Link] == "" {
				counts[p.Link]++
			}
		}
	}
	for _, g := range games {
		if !linkedRoster(g) {
			continue
		}
		needed := false
		for _, p := range g.Players {
			if p.Role == "enemy" && counts[p.Link] >= 2 && s.names[p.Link] == "" {
				delete(counts, p.Link)
				needed = true
			}
		}
		if !needed {
			continue
		}
		if requests%20 == 0 && c.account(ctx) != nil {
			return
		}
		requests++
		v, err := c.get(ctx, fmt.Sprintf("/lol-match-history/v1/games/%d", g.ID))
		if err != nil {
			if err.Error() == "HTTP 404" || err.Error() == "HTTP 415" {
				continue
			}
			return
		}
		check, err := analyze(v, g.ID, c.platform, c.owner)
		if err != nil || check.Start != g.Start || !s.attach(&check, v, c.owner) {
			return
		}
	}
	return requests
}
