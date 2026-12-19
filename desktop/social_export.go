package desktop

import (
	"aramreport/probe/annual"
	"crypto/sha256"
	"encoding/json"
	"io/fs"
	"os"
	"path/filepath"
)

// Only name contacts who appeared and repeat opponents. Numbering is local
// to this report. IDs linking multiple scans are never exported.
func (s *socialRoster) snapshot(games []game) annual.SocialSnapshot {
	out, _ := s.indexedSnapshot(games)
	return out
}
func (s *socialRoster) indexedSnapshot(games []game) (annual.SocialSnapshot, map[string]int) {
	out := annual.SocialSnapshot{Matches: map[int64]annual.Roster{}, Guests: map[int64][]int{}}
	visits := map[string]int{}
	guests := map[string]int{}
	counts := map[string]int{}
	ids := map[string]int{}
	seen := map[int64]bool{}
	var verified []game
	for _, g := range games {
		if seen[g.ID] || !linkedRoster(g) {
			continue
		}
		seen[g.ID] = true
		verified = append(verified, g)
		for _, p := range g.Players {
			if p.Role != "self" && p.Link != "" {
				visits[p.Link]++
			}
			if p.Role == "enemy" {
				counts[p.Link]++
			}
		}
	}
	for _, g := range verified {
		record := annual.Roster{Allies: []int{}, Enemies: []int{}}
		for _, p := range g.Players {
			if p.Link == "" {
				continue
			}
			name, friend := s.friends[p.Link]
			// A repeated teammate can be absent from the names table. Keep
			// these anonymous encounters independent of the friend graph.
			if !friend && p.Role != "self" && visits[p.Link] >= 2 {
				if guests[p.Link] == 0 {
					guests[p.Link] = len(guests) + 1
				}
				ref := guests[p.Link]
				if p.Role == "enemy" {
					ref = -ref
				}
				out.Guests[g.ID] = append(out.Guests[g.ID], ref)
			}
			if !friend && (p.Role != "enemy" || counts[p.Link] < 2) {
				continue
			}
			if name == "" {
				name = s.names[p.Link]
			}
			i, exists := ids[p.Link]
			if !exists {
				i = len(out.Names)
				ids[p.Link] = i
				out.Names = append(out.Names, annual.Contact{Name: name, Friend: friend})
			}
			if p.Role == "ally" {
				record.Allies = append(record.Allies, i)
				record.Picks = append(record.Picks, int(p.Champion))
			} else if p.Role == "enemy" {
				record.Enemies = append(record.Enemies, i)
			}
		}
		out.Matches[g.ID] = record
	}
	return out, ids
}
func (s *socialRoster) save(dir string, games []game) error {
	if s == nil {
		return nil
	}
	out, ids := s.indexedSnapshot(games)
	if len(out.Matches) == 0 {
		return nil
	}
	raw, err := json.Marshal(out)
	if err != nil {
		return err
	}
	if err := writeCache(filepath.Join(dir, "social.json"), raw); err != nil {
		return err
	}
	if s.profileDir != "" {
		for link, i := range ids {
			if out.Names[i].Friend || out.Names[i].Name == "" {
				delete(ids, link)
			}
		}
		index := rivalIndex{Folder: filepath.Base(dir), Digest: sha256.Sum256(raw), Refs: ids}
		if b, err := json.Marshal(index); err == nil {
			// Optional acceleration only. A missing index falls back to the LCU.
			_ = writeCache(filepath.Join(s.profileDir, "rival-index.json"), b)
		}
	}
	return nil
}

// The cache holds only pseudonymous links and references into one verified
// private snapshot. Display names remain exclusively in the private report.
type rivalIndex struct {
	Folder string
	Digest [32]byte
	Refs   map[string]int
}

func (s *socialRoster) restoreRivals(root string) {
	b, err := os.ReadFile(filepath.Join(s.profileDir, "rival-index.json"))
	var idx rivalIndex
	if err != nil || json.Unmarshal(b, &idx) != nil || !autoFolder.MatchString(idx.Folder) {
		return
	}
	reports, err := os.OpenRoot(filepath.Join(root, "reports"))
	if err != nil {
		return
	}
	defer reports.Close()
	raw, err := fs.ReadFile(reports.FS(), idx.Folder+"/social.json")
	if err != nil || sha256.Sum256(raw) != idx.Digest {
		return
	}
	var old annual.SocialSnapshot
	if json.Unmarshal(raw, &old) != nil {
		return
	}
	for link, i := range idx.Refs {
		if i < 0 || i >= len(old.Names) || old.Names[i].Friend || s.names[link] != "" {
			continue
		}
		if _, friend := s.friends[link]; !friend {
			s.names[link] = gameName(object{"gameName": old.Names[i].Name})
		}
	}
}
