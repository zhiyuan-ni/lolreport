package desktop

import (
	"aramreport/probe/annual"
	"encoding/csv"
	"encoding/json"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"time"
)

func (r *report) text() string {
	var b strings.Builder
	fmt.Fprintf(&b, "LOLReport  |  %s  |  All game modes\r\n\r\n", r.Region)
	for i, s := range []source{r.LCU, r.SGP} {
		fmt.Fprintf(&b, "%s  |  Pages %d  |  Unique IDs %d  |  Confirmed Mayhem matches %d  |  Stop reason (%s)  |  Other platforms %d  |  Invalid IDs %d\r\n", []string{"LCU", "SGP"}[i], s.Pages, s.UniqueIDs, s.Confirmed2400, s.Stop, s.Foreign, s.Invalid)
	}
	if r.SGPDiagnostics != nil {
		r.SGPDiagnostics.writeTo(&b)
	}
	if s := r.History; s != nil {
		fmt.Fprintf(&b, "Local history  |  Added %d  |  Updated %d  |  Unchanged %d  |  Total %d\r\n", s.Added, s.Updated, s.Unchanged, s.Total)
	}
	if s := r.Collection; s != nil {
		fmt.Fprintf(&b, "Archive upgrades %d  |  Additional rival name requests %d\r\n", s.ArchiveUpgrades, s.RivalLookups)
		fmt.Fprintf(&b, "SUMMARY  |  Batch requests %d  |  Individual requests %d  |  Personal matches %d  |  LCU detail requests %d  |  Fallbacks %d  |  Archived matches %d\r\n", s.BatchRequests, s.SingleRequests, s.SummaryMatches, s.LCURequests, s.Fallbacks, s.Archived)
		if s.SummaryStop != "" {
			fmt.Fprintf(&b, "SUMMARY requests stopped (%s)\r\n", s.SummaryStop)
		}
	}
	if s := r.GameLogs; s != nil {
		fmt.Fprintf(&b, "Local game logs  |  Files %d  |  Skipped %d  |  Unique IDs %d  |  Additional IDs %d  |  Additional confirmed matches %d (Mayhem %d)  |  %s\r\n", s.Files, s.Skipped, s.UniqueIDs, s.ExtraIDs, s.ExtraMatches, s.ExtraMayhem, s.Stop)
	}
	fmt.Fprintf(&b, "The LCU list identified %d Mayhem matches. SGP added %d confirmed Mayhem matches after deduplication.\r\n", r.LCU.Listed2400, r.SGPExtraMayhem)
	fmt.Fprintf(&b, "All queues  |  Unique matches %d  |  Details available %d (cached %d)  |  Failed %d  |  Pending %d. %s.\r\n", r.UniqueIDs, r.Details, r.CacheHits, r.Failed, r.Pending, r.Stop)
	for msg, count := range r.Errors {
		fmt.Fprintf(&b, "  %s x %d\r\n", msg, count)
	}
	fmt.Fprintf(&b, "\r\nConfirmed personal matches %d  |  Outside the recap %d\r\n", r.Matches, r.OtherQueues)
	for _, mode := range annual.ModeNames() {
		if n := r.Modes[mode[0]]; n > 0 {
			fmt.Fprintf(&b, "  %-14s %d\r\n", mode[1], n)
		}
	}
	if r.OtherQueues > 0 {
		b.WriteString("Practice, tutorials and matches without player details stay outside the recap.\r\n")
	}
	if r.EarliestUTC != "" {
		fmt.Fprintf(&b, "Confirmed history (UTC)  %s to %s\r\n", r.EarliestUTC, r.LatestUTC)
	}
	if r.Matches+r.Mayhem == 0 {
		b.WriteString("No matches confirmed in this scan. Check the list and detail results before drawing conclusions about your history.\r\n")
	}
	if r.Mayhem == 0 {
		return b.String()
	}
	fmt.Fprintf(&b, "\r\nItem and augment coverage in ARAM Mayhem (queue 2400)\r\nConfirmed Mayhem matches %d  |  Matches with 10 player records %d\r\n", r.Mayhem, r.TenPlayers)
	fmt.Fprintf(&b, "Matches with fields for all 10 players  |  Items %d  |  Augments %d\r\n", r.TenItemFields, r.TenAugmentFields)
	fmt.Fprintf(&b, "Matches with positive IDs for all 10 players  |  Items %d  |  Augments %d\r\n", r.TenItemsPositive, r.TenAugmentsPositive)
	fmt.Fprintf(&b, "All 10 players had at least one regular item ID and one augment ID in %d of %d matches.\r\n\r\n", r.TenBothPositive, r.Mayhem)
	for _, key := range []string{"all", "self", "ally", "enemy", "unknown"} {
		cov := r.ByRole[key]
		if key == "all" {
			cov = &r.Totals
		}
		if cov == nil {
			continue
		}
		name := map[string]string{"all": "All players", "self": "Self", "ally": "Allies", "enemy": "Opponents", "unknown": "Unknown"}[key]
		fmt.Fprintf(&b, "%-11s | Records %d | Item fields %d | Augment fields %d | Item IDs %d | Augment IDs %d | Both %d\r\n", name, cov.Players, cov.ItemFields, cov.AugmentFields, cov.ItemsPositive, cov.AugmentsPositive, cov.BothPositive)
	}
	fmt.Fprintf(&b, "Player records with numeric values  |  All 7 item slots %d  |  First 4 augment slots %d\r\n", r.Totals.AllItemFields, r.Totals.FourAugmentFields)
	fmt.Fprintf(&b, "All 10 players had values in 7 item slots and the first 4 augment slots (including zeros) in %d of %d matches.\r\n", r.TenBaseSlots, r.Mayhem)
	if n := r.Totals.Players; n > 0 {
		b.WriteString("\r\nSlot coverage  |  Returned values (including zeros) / player records  |  Percentage  |  (Positive IDs)\r\n")
		for i, v := range r.Totals.Items {
			fmt.Fprintf(&b, "item%d            %d / %d   %.1f%%    (%d)\r\n", i, v.Returned, n, 100*float64(v.Returned)/float64(n), v.Positive)
		}
		for i, v := range r.Totals.Augments {
			fmt.Fprintf(&b, "playerAugment%d   %d / %d   %.1f%%    (%d)\r\n", i+1, v.Returned, n, 100*float64(v.Returned)/float64(n), v.Positive)
		}
	}
	b.WriteString("\r\nResults cover only the visible sample. Some slots may be missing even when an ID is present. In players.csv, a blank means no valid number was available. A zero means the client returned zero.\r\n")
	return b.String()
}
func slot(n int64) string {
	if n < 0 {
		return ""
	}
	return strconv.FormatInt(n, 10)
}
func (r *report) save(root string) (string, error) {
	parent := filepath.Join(root, "reports")
	if e := os.MkdirAll(parent, 0700); e != nil {
		return "", e
	}
	// A concurrent offline rebuild must never overwrite another snapshot.
	var dir string
	for at := time.Now(); ; at = at.Add(time.Millisecond) {
		dir = filepath.Join(parent, at.Format("20060102-150405.000")+"-"+r.Region)
		if err := os.Mkdir(dir, 0700); os.IsExist(err) {
			continue
		} else if err != nil {
			return "", err
		}
		break
	}
	if err := r.social.save(dir, r.games); err != nil {
		return "", err
	}
	if r.snapshot != nil {
		raw, err := json.Marshal(r.snapshot)
		if err != nil {
			return "", err
		}
		if err = writeCache(filepath.Join(dir, "social.json"), raw); err != nil {
			return "", err
		}
	}
	if err := r.saveChallenges(dir); err != nil {
		return "", err
	}
	data, e := json.MarshalIndent(r.summary, "", "  ")
	if e != nil {
		return "", e
	}
	for name, bytes := range map[string][]byte{"summary.json": data, "summary.txt": []byte("\uFEFF" + r.text())} {
		if e := os.WriteFile(filepath.Join(dir, name), bytes, 0600); e != nil {
			return "", e
		}
	}
	f, e := os.Create(filepath.Join(dir, "players.csv"))
	if e != nil {
		return "", e
	}
	err := r.writePlayers(f)
	if closeErr := f.Close(); err == nil {
		err = closeErr
	}
	return dir, err
}

// Keep the report builder and the private CSV export on the same roster schema.
func (r *report) writePlayers(dst io.Writer) error {
	w := csv.NewWriter(dst)
	w.UseCRLF = true
	header := strings.Split("gameId,startUTC,LCU,SGP,participantId,team,role,champion,item0,item1,item2,item3,item4,item5,item6,playerAugment1,playerAugment2,playerAugment3,playerAugment4,playerAugment5,playerAugment6", ",")
	if r.GameLogs != nil {
		header = append(header, "gameLog")
	}
	w.Write(append(append(header, combatColumns...), "queue"))
	for _, g := range r.games {
		if annual.IsCustomQueue(g.Queue) {
			continue
		}
		src := r.from[g.ID]
		for _, p := range g.Players {
			row := []string{slot(g.ID), g.date(), strconv.FormatBool(src.LCU), strconv.FormatBool(src.SGP), slot(p.Participant), slot(p.Team), p.Role, slot(p.Champion)}
			for _, n := range p.Items {
				row = append(row, slot(n))
			}
			for _, n := range p.Augments {
				row = append(row, slot(n))
			}
			if r.GameLogs != nil {
				row = append(row, strconv.FormatBool(src.Log))
			}
			if s := g.Personal; p.Role == "self" && s != nil {
				for _, v := range s.fields() {
					if v == &s.Placement && *v == 0 {
						row = append(row, "")
					} else {
						row = append(row, slot(*v))
					}
				}
			} else {
				row = append(row, make([]string, len(combatColumns))...)
			}
			w.Write(append(row, slot(g.Queue)))
		}
	}
	w.Flush()
	return w.Error()
}

// Keep optional personal data separate from the existing CSV schema and HTML.
func (r *report) saveChallenges(dir string) error {
	var rows [][]string
	for _, g := range r.games {
		s := g.SummaryData
		if s == nil || !g.recapped() {
			continue
		}
		row := []string{slot(g.ID), slot(g.Queue), g.date(), slot(s.GameStartTimestamp)}
		for _, k := range challengeFields {
			n := s.Challenges[k]
			value := ""
			if x, e := n.Float64(); e == nil && x >= 0 {
				value = n.String()
			}
			row = append(row, value)
		}
		rows = append(rows, row)
	}
	if len(rows) == 0 {
		return nil
	}
	f, e := os.OpenFile(filepath.Join(dir, "challenges.csv"), os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0600)
	if e != nil {
		return e
	}
	w := csv.NewWriter(f)
	w.UseCRLF = true
	header := append([]string{"gameId", "queue", "creationUTC", "gameStartTimestamp"}, challengeFields...)
	if err := w.WriteAll(append([][]string{header}, rows...)); err != nil {
		f.Close()
		return err
	}
	return f.Close()
}
