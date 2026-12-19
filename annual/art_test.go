package annual

import (
	"encoding/base64"
	"encoding/binary"
	"encoding/json"
	"testing"
)

func TestChampionModel(t *testing.T) {
	t.Run("ARAM-85 embed a single local rig only for a personal Blitzcrank pick", func(t *testing.T) {
		d := recap{Games: []match{{Champion: 142, Roster: &Roster{Picks: []int{53}}}}}
		if err := d.loadChampionModels(); err != nil {
			t.Fatal(err)
		}
		if d.ChampionModels != nil {
			t.Fatal("a teammate's pick should not add a model")
		}
		d.Games = append(d.Games, match{Champion: 53}, match{Champion: 53})
		if err := d.loadChampionModels(); err != nil {
			t.Fatal(err)
		}
		b, err := base64.StdEncoding.DecodeString(d.ChampionModels[53])
		if err != nil || len(d.ChampionModels) != 1 || len(b) < 28 || string(b[:4]) != "glTF" {
			t.Fatal("expected a single embedded binary glTF for champion 53")
		}
		word := binary.LittleEndian.Uint32
		end := 20 + int(word(b[12:16]))
		if word(b[4:8]) != 2 || int(word(b[8:12])) != len(b) || string(b[16:20]) != "JSON" ||
			end+8 > len(b) || string(b[end+4:end+8]) != "BIN\x00" {
			t.Fatal("invalid GLB 2.0 chunks")
		}
		var model struct {
			Buffers []struct{ URI string }
			Images  []struct {
				MimeType, URI string
				BufferView    *int
			}
			Skins      []struct{ Joints []int }
			Animations []struct {
				Name     string
				Channels []json.RawMessage
			}
		}
		if err := json.Unmarshal(b[20:end], &model); err != nil {
			t.Fatal(err)
		}
		if len(model.Buffers) != 1 || model.Buffers[0].URI != "" || len(model.Images) != 1 ||
			model.Images[0].URI != "" || model.Images[0].MimeType != "image/png" || model.Images[0].BufferView == nil {
			t.Fatal("the model must carry its own mesh and texture")
		}
		if len(model.Skins) != 1 || len(model.Skins[0].Joints) != 11 || len(model.Animations) != 1 ||
			model.Animations[0].Name != "Boiler idle" || len(model.Animations[0].Channels) != 33 {
			t.Fatal("incomplete Blitzcrank rig or idle clip")
		}
	})
}

func TestChampionArt(t *testing.T) {
	t.Run("ARAM-79 every champion in the collection has an embedded illustration", func(t *testing.T) {
		raw, err := assets.ReadFile("assets/collection.json")
		if err != nil {
			t.Fatal(err)
		}
		var ref collection
		if err := json.Unmarshal(raw, &ref); err != nil {
			t.Fatal(err)
		}
		needed := map[int]bool{}
		for _, id := range ref.Champions {
			needed[id] = true
		}
		var d recap
		if err := d.loadArt(needed); err != nil {
			t.Fatal(err)
		}
		if len(needed) != 173 || len(d.ChampionArt) != len(needed) {
			t.Fatalf("unexpected coverage: %d champions and %d aliases", len(needed), len(d.ChampionArt))
		}
		for id, want := range map[int]string{53: "Blitzcrank", 62: "MonkeyKing", 142: "Zoe"} {
			if d.ChampionArt[id] != want {
				t.Errorf("champion %d maps to %q, want %q", id, d.ChampionArt[id], want)
			}
		}
		seen := map[string]bool{}
		for id := range needed {
			key := d.ChampionArt[id]
			if key == "" || seen[key] {
				t.Fatalf("missing or duplicate alias for %d: %q", id, key)
			}
			seen[key] = true
			b, err := base64.StdEncoding.DecodeString(d.Art[key])
			if err != nil || len(b) < 1000 || string(b[:4]) != "RIFF" || string(b[8:12]) != "WEBP" {
				t.Errorf("invalid WebP for %d (%s)", id, key)
			}
		}
	})
	t.Run("ARAM-79 a small export only adds the needed illustrations to the theme set", func(t *testing.T) {
		var d recap
		if err := d.loadArt(map[int]bool{142: true, 99999: true}); err != nil {
			t.Fatal(err)
		}
		for _, key := range []string{"opening", "Jayce_2", "Blitzcrank", "Zoe"} {
			if d.Art[key] == "" {
				t.Errorf("expected artwork for %s", key)
			}
		}
		if d.Art["Veigar"] != "" || d.Art[""] != "" {
			t.Fatal("unneeded or unknown champion in artwork")
		}
	})
}
