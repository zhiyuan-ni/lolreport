package annual

import (
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"strconv"
	"strings"
	"sync"
)

// The launcher uses the same embedded art, champion names and stage as the report.
// Expose only fixed filenames and IDs in the embedded catalog.
type centerHero struct {
	alias    string
	names    [2]string
	portrait string
}

var centerHeroes = sync.OnceValue(func() map[int]centerHero {
	raw, err := assets.ReadFile("assets/champion-art.json")
	var aliases map[int]string
	if err != nil || json.Unmarshal(raw, &aliases) != nil {
		return nil
	}
	raw, err = assets.ReadFile("assets/catalog.json")
	var entries map[string][]string
	if err != nil || json.Unmarshal(raw, &entries) != nil {
		return nil
	}
	heroes := map[int]centerHero{}
	for id, alias := range aliases {
		h := centerHero{alias: alias, names: [2]string{alias, alias}}
		if row := entries["c"+strconv.Itoa(id)]; len(row) >= 3 {
			h.names = [2]string{row[0], row[1]}
			h.portrait = row[2]
		}
		heroes[id] = h
	}
	return heroes
})

func CenterHeroNames(id int) [2]string {
	if hero, ok := centerHeroes()[id]; ok {
		return hero.names
	}
	name := fmt.Sprintf("#%d", id)
	return [2]string{name, name}
}

func CenterModeNames(key string) [2]string {
	for _, mode := range modeTable().modes {
		if mode.Key == key {
			return mode.Names
		}
	}
	return [2]string{key, key}
}

var centerStage = sync.OnceValues(func() ([]byte, error) {
	var js []byte
	for _, file := range []string{
		"vendor/THREE-LICENSE.txt", "vendor/renderer.min.js",
		"viewer/stage/owl.js", "viewer/stage/foundry.js", "viewer/stage/stage-design.js",
		"viewer/stage/studio.js", "viewer/stage/stage.js",
	} {
		raw, err := assets.ReadFile(file)
		if err != nil {
			return nil, err
		}
		switch file {
		case "vendor/THREE-LICENSE.txt":
			js = append(js, "/* "...)
			js = append(js, raw...)
			js = append(js, " */\nfunction loadSceneEngine() {\n"...)
		case "vendor/renderer.min.js":
			js = append(js, raw...)
			js = append(js, "\nreturn RecapEngine;\n}\n"...)
		default:
			js = append(js, raw...)
			js = append(js, '\n')
		}
	}
	return js, nil
})

func CenterAsset(kind string, id int) ([]byte, error) {
	switch kind {
	case "stage.js":
		return centerStage()
	case "poro.webp", "opening.webp":
		return assets.ReadFile("assets/images/" + kind)
	case "outfit.woff2":
		return assets.ReadFile("assets/" + kind)
	case "art", "portrait":
		hero, ok := centerHeroes()[id]
		if !ok {
			return assets.ReadFile("assets/images/opening.webp")
		}
		if kind == "portrait" && hero.portrait != "" {
			return base64.StdEncoding.DecodeString(hero.portrait)
		}
		return assets.ReadFile("assets/images/" + hero.alias + ".webp")
	}
	return nil, fs.ErrNotExist
}

// Decode the game asset as data. Never load JavaScript from a cached HTML file.
func CenterModel(root string, id int) ([]byte, error) {
	h, ok := centerHeroes()[id]
	if !ok {
		return nil, fs.ErrNotExist
	}
	dir, err := os.OpenRoot(root)
	if err != nil {
		return nil, err
	}
	defer dir.Close()
	prefix := "assets-cache/glb/" + modelPatch + "/"
	raw, err := fs.ReadFile(dir.FS(), prefix+"report.json")
	if err != nil {
		return nil, err
	}
	var manifest struct {
		Skins map[string]struct{ RestingClip string }
	}
	if err = json.Unmarshal(raw, &manifest); err != nil {
		return nil, err
	}
	key := strings.ToLower(h.alias) + "_skin0"
	clip := manifest.Skins[key].RestingClip
	if clip == "" {
		return nil, fs.ErrNotExist
	}
	file := prefix + key + ".glb"
	info, err := fs.Stat(dir.FS(), file)
	if err != nil || !info.Mode().IsRegular() || info.Size() > 64<<20 {
		return nil, errors.New("invalid local model")
	}
	raw, err = fs.ReadFile(dir.FS(), file)
	if err != nil {
		return nil, err
	}
	return idleGLB(raw, clip)
}
