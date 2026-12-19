package annual

import (
	"encoding/base64"
	"encoding/json"
)

// Only personal picks open a 3D champion recap. A match against a champion
// should not add its GLB to the report. Never read arbitrary local models here.
func (d *recap) loadChampionModels() error {
	const blitzcrank = 53
	for _, game := range d.Games {
		if game.Champion != blitzcrank {
			continue
		}
		raw, err := assets.ReadFile("assets/Blitzcrank.glb")
		if err != nil {
			return err
		}
		d.ChampionModels = map[int]string{blitzcrank: base64.StdEncoding.EncodeToString(raw)}
		break
	}
	return nil
}

// Carry the illustrations needed by every local view, including the standings
// of inactive modes. Each WebP appears once even when many chapters share it.
func (d *recap) loadArt(needed map[int]bool) error {
	raw, err := assets.ReadFile("assets/champion-art.json")
	if err != nil {
		return err
	}
	if err := json.Unmarshal(raw, &d.ChampionArt); err != nil {
		return err
	}
	// Theme, directory and group illustrations also appear without a named champion.
	names := []string{
		"opening", "Ashe", "Aurora", "Bard", "Braum", "Ekko", "Ezreal", "Jayce", "Jinx",
		"Katarina", "Leona", "Lux", "Nautilus", "Ornn", "Sylas", "Xayah", "Jayce_2",
		"Yasuo", "TwistedFate", "Mel", "Blitzcrank", "TahmKench", "Alistar", "Ambessa",
		"Rumble", "Shyvana", "Ryze", "Heimerdinger", "Draven", "Kindred", "Nunu", "Taric",
		"Amumu", "Milio", "Zed", "Rakan", "Shen", "Kled", "Pantheon", "Azir", "Viktor", "Ziggs",
	}
	for id := range needed {
		names = append(names, d.ChampionArt[id])
	}
	d.Art = make(map[string]string)
	for _, name := range names {
		if name == "" || d.Art[name] != "" {
			continue
		}
		raw, err := assets.ReadFile("assets/images/" + name + ".webp")
		if err != nil {
			return err
		}
		d.Art[name] = base64.StdEncoding.EncodeToString(raw)
	}
	return nil
}
