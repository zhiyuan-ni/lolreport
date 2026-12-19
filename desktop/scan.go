package desktop

import (
	"aramreport/probe/annual"
	"context"
	"crypto/sha256"
	"fmt"
	"os"
	"path/filepath"
)

type origins struct {
	sgpOffset                    int
	LCU, SGP, Log                bool
	custom, lcuMayhem, sgpMayhem bool
}

const noListedMatches = "No IDs to check. Review the list status for each source"

type report struct {
	summary
	progress func(scanProgress)
	library  *historySet
	snapshot *annual.SocialSnapshot
	social   *socialRoster
	order    []int64
	from     map[int64]origins
	games    []game
}

type scanProgress struct {
	Phase                                  string
	Found, Checked, Total, Cached, Matches int
}

func (r *report) notifyScan(phase string, total int) {
	if r.progress != nil {
		found := r.UniqueIDs
		if phase == "listing" {
			found = 0
			for _, id := range r.order {
				if !r.from[id].custom && (r.library == nil || !r.library.excluded[id]) {
					found++
				}
			}
		}
		r.progress(scanProgress{Phase: phase, Found: found, Checked: r.Checked, Total: total, Cached: r.CacheHits, Matches: r.Matches})
	}
}
func newReport(region string) *report {
	return &report{summary: summary{Version: version, Region: region, ByRole: map[string]*coverage{}, Modes: map[string]int{}, Errors: map[string]int{}, SGP: source{Stop: "not selected"}}, from: make(map[int64]origins)}
}

// Keep excluded IDs in from so an ID-only source cannot resurrect a lobby.
// Recount the union when the list, cache or detail reveals a custom game.
func (r *report) filterCustom() {
	r.LCU.UniqueIDs, r.LCU.Listed2400 = 0, 0
	r.SGP.UniqueIDs, r.SGP.Listed2400 = 0, 0
	if r.GameLogs != nil {
		r.GameLogs.UniqueIDs, r.GameLogs.ExtraIDs = 0, 0
	}
	kept := r.order[:0]
	for _, id := range r.order {
		src := r.from[id]
		if src.custom {
			continue
		}
		kept = append(kept, id)
		if src.LCU {
			r.LCU.UniqueIDs++
		}
		if src.SGP {
			r.SGP.UniqueIDs++
		}
		if src.lcuMayhem {
			r.LCU.Listed2400++
		}
		if src.sgpMayhem {
			r.SGP.Listed2400++
		}
		if src.Log && r.GameLogs != nil {
			r.GameLogs.UniqueIDs++
			if !src.LCU {
				r.GameLogs.ExtraIDs++
			}
		}
	}
	r.order, r.UniqueIDs = kept, len(kept)
}

func (r *report) list(ctx context.Context, c *client, deep bool) *sgpWalk {
	var walk *sgpWalk
	s, size, limit, name := &r.LCU, 20, 1000, "LCU"
	page := c.recentPage
	if deep {
		walk = newSGPWalk(c)
		r.SGPDiagnostics = walk.diag
		page = walk.page
		s, size, limit, name = &r.SGP, 100, 200, "SGP"
	}
	s.Stop = "reached the 20,000-record limit"
	for i := 0; i < limit; i++ {
		rows, e := page(ctx, i*size, size)
		if e != nil {
			s.Stop = e.Error()
			break
		}
		s.Pages++
		if len(rows) == 0 {
			s.Stop = "empty page"
			break
		}
		added, valid, invalid := 0, 0, 0
		for j, row := range rows {
			id, foreign := parseID(row, c.platform)
			if foreign {
				s.Foreign++
				continue
			}
			if id <= 0 {
				s.Invalid++
				invalid++
				continue
			}
			valid++
			src, exists := r.from[id]
			src.custom = src.custom || customLobby(obj(row))
			if deep && src.SGP || !deep && src.LCU {
				r.from[id] = src
				continue
			}
			if !exists {
				r.order = append(r.order, id)
			}
			listed := number(obj(row)["queueId"]) == mayhemQueue
			if deep {
				src.SGP = true
				src.sgpOffset = i*size + j
				src.sgpMayhem = listed
			} else {
				src.LCU = true
				src.lcuMayhem = listed
			}
			r.from[id] = src
			if !src.custom {
				s.UniqueIDs++
			}
			// Pagination must advance even past a full page of custom lobbies.
			added++
		}
		r.notifyScan("listing", 0)
		fmt.Printf("\r%s page %d | %d unique match IDs on this platform    ", name, i+1, s.UniqueIDs)
		if added == 0 && valid > 0 {
			s.Stop = "repeated page with no new IDs"
			break
		}
		if added == 0 && invalid > 0 {
			s.Stop = "no valid IDs on this page"
			break
		}
		if len(rows) < size {
			s.Stop = "short page"
			break
		}
	}
	fmt.Printf("\n%s listing ended (%s)\n", name, s.Stop)
	r.filterCustom()
	if s.incomplete() || s.UniqueIDs == 0 {
		return nil
	}
	return walk
}

func cacheDir(root string, c *client) string {
	return filepath.Join(root, "private-cache", fmt.Sprintf("%x", sha256.Sum256([]byte("v1:"+c.platform+":"+c.owner)))[:24])
}
func (r *report) scan(ctx context.Context, c *client, mode string, refresh bool, root string) {
	r.list(ctx, c, false)
	var walk *sgpWalk
	if mode == "deep" && ctx.Err() == nil {
		walk = r.list(ctx, c, true)
	}
	if mode == "logs" && ctx.Err() == nil {
		r.listLogs(ctx, c)
	}
	if r.library != nil {
		for id := range r.library.excluded {
			if src, listed := r.from[id]; listed {
				src.custom = true
				r.from[id] = src
			}
		}
		r.filterCustom()
	}
	r.details(ctx, c, refresh, root, walk)
}

func (r *report) details(ctx context.Context, c *client, refresh bool, root string, walk *sgpWalk) {
	r.Stop = "Processed the visible match list"
	dir := cacheDir(root, c)
	if err := os.MkdirAll(dir, 0700); err != nil {
		r.Stop = "Cannot write to the cache directory"
		r.Pending = r.UniqueIDs
		return
	}
	r.notifyScan("details", r.UniqueIDs)
	plan := r.plan(ctx, dir, refresh, walk)
	failures, network := 0, 0
	for i, id := range r.order {
		if ctx.Err() != nil {
			r.Stop = "Scan canceled"
			break
		}
		src := r.from[id]
		logOnly := src.Log && !src.LCU
		g, cached := plan.cache[id]
		var err error
		upgrade := cached && g.outdated(r.social != nil)
		hit := cached && !upgrade
		if i == 0 || logOnly || (!hit && network >= 20) {
			if e := c.account(ctx); e != nil {
				r.Stop = e.Error()
				break
			}
			network = 0
		}
		if e := plan.load(ctx, id, src, r.social); e != nil {
			r.Stop = e.Error()
			break
		}
		result, fromSummary := plan.ready[id]
		if fromSummary || !hit {
			old := g
			if fromSummary {
				g, hit = result, false
				delete(plan.ready, id)
				if g.recapped() {
					plan.stats.SummaryMatches++
				}
			} else {
				network++
				plan.stats.LCURequests++
				if walk != nil && src.SGP {
					plan.stats.Fallbacks++
				}
				var raw any
				raw, err = c.get(ctx, fmt.Sprintf("/lol-match-history/v1/games/%d", id))
				if err == nil {
					g, err = analyze(raw, id, c.platform, c.owner)
					if err == nil && r.social != nil && !annual.IsCustomQueue(g.Queue) {
						g.RosterChecked = !r.social.attach(&g, raw, c.owner)
					}
					if err == nil && (logOnly && !g.validLogDetail() || upgrade && (!g.validLogDetail() || !g.cacheable())) {
						err = fmt.Errorf("could not confirm the signed-in player in the match details")
					}
				}
			}
			if ctx.Err() != nil {
				r.Stop = "Scan canceled"
				break
			}
			if err == nil && g.cacheable() {
				if saveDetail(dir, g) != nil {
					r.Stop = "Failed to write the cache"
					break
				}
			}
			// A legacy record still has usable picks if the new fields are unavailable.
			// Without players it stays outside the recap, as in earlier versions.
			if upgrade && err != nil && (err.Error() == "HTTP 415" || err.Error() == "HTTP 404") {
				g, err = old, nil
				hit = true
			}
		}
		if err == nil && annual.IsCustomQueue(g.Queue) {
			src.custom = true
			r.from[id] = src
			failures = 0
			continue
		}
		if hit {
			r.CacheHits++
		}
		r.Checked++
		if err != nil {
			failures++
			r.Failed++
			r.Errors[err.Error()]++
			if err.Error() == "HTTP 401" || err.Error() == "HTTP 403" || err.Error() == "HTTP 429" || failures >= 8 {
				r.Stop = "Stopped fetching match details after " + err.Error()
				break
			}
		} else {
			failures = 0
			r.add(g, src.LCU, src.SGP)
			if logOnly && g.recapped() {
				r.GameLogs.ExtraMatches++
				if g.Queue == mayhemQueue {
					r.GameLogs.ExtraMayhem++
				}
			}
			if g.recapped() || g.Queue == mayhemQueue {
				r.games = append(r.games, g)
			}
		}
		r.notifyScan("details", r.UniqueIDs)
		if i%10 == 0 || i == len(r.order)-1 {
			fmt.Printf("\rChecked %d/%d | Personal matches %d (Mayhem %d) | Failed %d | Cached %d   ", r.Checked, r.UniqueIDs, r.Matches, r.Mayhem, r.Failed, r.CacheHits)
		}
	}
	r.filterCustom()
	if walk != nil && r.Stop == "Processed the visible match list" && ctx.Err() == nil {
		if e := c.account(ctx); e != nil {
			r.Stop = e.Error()
		} else if e := r.addArchive(ctx, dir, plan); e != nil {
			r.Stop = e.Error()
		}
	}
	if ctx.Err() != nil {
		r.Stop = "Scan canceled"
	}
	if r.UniqueIDs == 0 && ctx.Err() == nil {
		r.Stop = noListedMatches
	}
	r.Pending = r.UniqueIDs - r.Checked
	fmt.Println()
}

// Versions before 0.13.0 stored only the queue of other modes. Those records
// need one more request, as do records without owner stats or linked players.
func (g game) outdated(social bool) bool {
	if annual.ModeOf(g.Queue) == "" {
		return false
	}
	if len(g.Players) == 0 {
		return true
	}
	if !g.validLogDetail() {
		return false
	}
	return g.Personal == nil || social && !linkedRoster(g) && !g.RosterChecked
}

func (g game) cacheable() bool {
	if annual.ModeOf(g.Queue) == "" {
		return true
	}
	return len(g.Players) > 0 && (g.Queue != mayhemQueue || fullRoster(g.Queue, len(g.Players)))
}

func writeCache(file string, data []byte) error {
	f, err := os.CreateTemp(filepath.Dir(file), "detail-*.tmp")
	if err != nil {
		return err
	}
	defer os.Remove(f.Name())
	_, err = f.Write(data)
	if e := f.Close(); err == nil {
		err = e
	}
	if err != nil {
		return err
	}
	return os.Rename(f.Name(), file)
}
