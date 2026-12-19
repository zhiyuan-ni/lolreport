package desktop

import (
	"aramreport/probe/annual"
	"context"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"sort"
)

// Cache only the owner's selected challenge values. A missing key is distinct
// from zero. Keep the recap clock on gameCreation, as in previous LCU exports.
var challengeFields = []string{
	"snowballsHit", "skillshotsDodged", "skillshotsHit", "poroExplosions",
	"killsOnRecentlyHealedByAramPack", "effectiveHealAndShielding",
	"killParticipation", "damagePerMinute", "teamDamagePercentage", "soloKills",
}

type summaryData struct {
	GameStartTimestamp int64
	Challenges         map[string]json.Number
}

type collectionStats struct {
	RivalLookups                                                                                     int
	BatchRequests, SingleRequests, SummaryMatches, LCURequests, Fallbacks, Archived, ArchiveUpgrades int
	SummaryStop                                                                                      string
}

const summaryPageSize = 40

type summaryPage struct {
	first, last int
	wanted      map[int64]bool
}

type detailPlan struct {
	walk  *sgpWalk
	pages map[int]*summaryPage
	ready map[int64]game
	cache map[int64]game
	stats *collectionStats
}

func readDetail(dir string, id int64) (game, bool) {
	g := game{Queue: -1}
	b, e := os.ReadFile(filepath.Join(dir, slot(id)+".json"))
	if e != nil || json.Unmarshal(b, &g) != nil || g.ID != id || g.Queue < 0 {
		return game{}, false
	}
	return g, true
}

func (r *report) detail(dir string, id int64) (game, bool) {
	if r.library != nil {
		if r.library.excluded[id] {
			return game{}, false
		}
		if g, ok := r.library.games[id]; ok {
			return g, true
		}
	}
	return readDetail(dir, id)
}

// Offsets come from the independent ID listing, including skipped lobbies.
// Do not use the position in the deduplicated LCU/SGP union as a page offset.
func (r *report) plan(ctx context.Context, dir string, refresh bool, w *sgpWalk) *detailPlan {
	p := &detailPlan{walk: w, pages: map[int]*summaryPage{}, ready: map[int64]game{}, cache: map[int64]game{}, stats: &collectionStats{}}
	if w != nil {
		r.Collection = p.stats
	}
	for _, id := range r.order {
		if ctx.Err() != nil {
			break
		}
		src := r.from[id]
		if !refresh {
			if g, ok := r.detail(dir, id); ok && (!src.Log || src.LCU || len(g.Players) == 0 || g.validLogDetail()) {
				p.cache[id] = g
				if !g.outdated(r.social != nil) && (g.SummaryData != nil || annual.ModeOf(g.Queue) == "" || !g.recapped()) {
					continue
				}
			}
		}
		if w == nil || !src.SGP {
			continue
		}
		offset := src.sgpOffset
		key := offset / summaryPageSize
		page := p.pages[key]
		if page == nil {
			page = &summaryPage{first: offset, last: offset, wanted: map[int64]bool{}}
			p.pages[key] = page
		}
		page.wanted[id] = true
		page.first = min(page.first, offset)
		page.last = max(page.last, offset)
	}
	return p
}

// Consume a page on demand so cancellation leaves completed pages on disk.
// Match by ID even if the list moved between requests. Never accept a duplicate.
func (p *detailPlan) load(ctx context.Context, id int64, src origins, social *socialRoster) error {
	key := src.sgpOffset / summaryPageSize
	page := p.pages[key]
	if !src.SGP || page == nil || !page.wanted[id] || p.stats.SummaryStop != "" {
		return nil
	}
	delete(p.pages, key)
	c := p.walk.c
	if err := c.account(ctx); err != nil {
		return err
	}
	q := historyRequest{summary: true, offset: page.first, count: page.last - page.first + 1}
	if len(page.wanted) == 1 {
		q.single = id
		p.stats.SingleRequests++
	} else {
		p.stats.BatchRequests++
	}
	return p.request(ctx, q, page.wanted, social)
}

func (p *detailPlan) request(ctx context.Context, q historyRequest, wanted map[int64]bool, social *socialRoster) error {
	c := p.walk.c
	rows, err := p.walk.query(ctx, "summary", q)
	if err != nil {
		// Shut down this SGP walk, including after a refusal. The existing LCU
		// detail path is independent of the remote service.
		p.stats.SummaryStop = err.Error()
		if ctx.Err() != nil {
			return ctx.Err()
		}
		return c.account(ctx)
	}
	if len(rows) > q.count {
		p.stats.SummaryStop = "oversized summary page"
		return nil
	}
	seen := map[int64]bool{}
	for _, v := range rows {
		wrapper := obj(v)
		m := obj(wrapper["json"])
		gid, foreign := parseID(m, c.platform)
		if foreign || gid <= 0 || !wanted[gid] {
			continue
		}
		if seen[gid] {
			delete(p.ready, gid)
			continue
		}
		seen[gid] = true
		if mid, exists := obj(wrapper["metadata"])["match_id"]; exists {
			if n, other := parseID(mid, c.platform); other || n != gid {
				continue
			}
		}
		if g, ok := parseSummary(m, gid, c, social); ok {
			p.ready[gid] = g
		}
	}
	return nil
}

func parseSummary(m object, id int64, c *client, s *socialRoster) (game, bool) {
	g, e := analyze(m, id, c.platform, c.owner)
	if e != nil {
		return game{}, false
	}
	if annual.ModeOf(g.Queue) == "" {
		return g, true
	}
	created := number(m["gameCreation"])
	if !g.recapped() || !g.cacheable() || g.Personal == nil || created <= 0 || g.Personal.Seconds <= 0 {
		return game{}, false
	}
	stats := g.Personal
	if min(stats.Won, stats.Kills, stats.Deaths, stats.Assists, stats.Damage, stats.Taken, stats.Gold) < 0 {
		return game{}, false
	}
	for _, p := range g.Players {
		if !allPresent(p.Items[:]) || g.Queue == mayhemQueue && !allPresent(p.Augments[:]) {
			return game{}, false
		}
	}
	if created < 100000000000 {
		created *= 1000
	}
	g.Start = created
	data := &summaryData{GameStartTimestamp: number(m["gameStartTimestamp"]), Challenges: map[string]json.Number{}}
	rows, _ := m["participants"].([]any)
	for _, v := range rows {
		row := obj(v)
		if number(row["championId"]) <= 0 || number(row["participantId"]) <= 0 {
			return game{}, false
		}
		if row["puuid"] == c.owner {
			challenges := obj(row["challenges"])
			for _, k := range challengeFields {
				if n, ok := challenges[k].(json.Number); ok {
					if val, err := n.Float64(); err == nil && val >= 0 {
						data.Challenges[k] = n
					}
				}
			}
		}
	}
	if s == nil {
		s = &socialRoster{names: map[string]string{}}
	}
	if !s.attach(&g, m, c.owner) {
		return game{}, false
	}
	g.SummaryData = data
	return g, true
}

// Only the signed-in profile's verified cache may extend a successful listing.
// No arbitrary report folders, log headers or external account IDs are imported.
func (r *report) addArchive(ctx context.Context, dir string, plan *detailPlan) error {
	ids, err := cachedIDs(dir)
	if err != nil {
		return fmt.Errorf("Cannot read the archive directory")
	}
	if r.library != nil {
		for id := range r.library.games {
			ids = append(ids, id)
		}
		sort.Slice(ids, func(i, j int) bool { return ids[i] < ids[j] })
	}
	for i, id := range ids {
		if ctx.Err() != nil {
			return ctx.Err()
		}
		if i > 0 && id == ids[i-1] {
			continue
		}
		if _, listed := r.from[id]; listed {
			continue
		}
		g, ok := r.detail(dir, id)
		if !ok || !g.recapped() || !g.cacheable() || g.Start <= 0 || g.Personal == nil {
			continue
		}
		// An old, verified match may still have a summary after leaving the
		// list. Keep the local copy if the server cannot confirm it again.
		if g.SummaryData == nil && plan.stats.SummaryStop == "" {
			if err := plan.walk.c.account(ctx); err != nil {
				return err
			}
			plan.stats.SingleRequests++
			q := historyRequest{summary: true, single: id, count: 1}
			if err := plan.request(ctx, q, map[int64]bool{id: true}, r.social); err != nil {
				return err
			}
			replacement, found := plan.ready[id]
			delete(plan.ready, id)
			if found && annual.IsCustomQueue(replacement.Queue) {
				r.from[id] = origins{custom: true}
				if err := saveDetail(dir, replacement); err != nil {
					return err
				}
				continue
			}
			if found && replacement.Queue == g.Queue && replacement.Start == g.Start && replacement.SummaryData != nil {
				if err := saveDetail(dir, replacement); err != nil {
					return err
				}
				g = replacement
				r.Collection.ArchiveUpgrades++
			}
		}
		r.games = append(r.games, g)
		r.add(g, false, false)
		r.Collection.Archived++
		r.CacheHits++
		r.Checked++
		r.UniqueIDs++
	}
	return nil
}

func saveDetail(dir string, g game) error {
	b, err := json.Marshal(g)
	if err != nil || writeCache(filepath.Join(dir, slot(g.ID)+".json"), b) != nil {
		return fmt.Errorf("Failed to write the cache")
	}
	return nil
}
