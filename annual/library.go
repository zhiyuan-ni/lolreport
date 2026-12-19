package annual

import (
	"encoding/base64"
	"encoding/json"
	"fmt"
	"hash/crc32"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"strings"
)

// The private HTML refers to a shared cache, so regenerating a report never
// duplicates the models. No paths or original game assets go into the share frame.
type idleLibrary struct {
	Base    string
	Files   map[int]string
	Effects *effectLibrary `json:",omitempty"`
}

type effectLibrary struct {
	Base  string
	Files map[int]string
}

var effectName = regexp.MustCompile(`^[0-9]+-[0-9a-f]{16}\.html$`)

// Only point to the optional local pages for champions with a usable model.
// The viewer also verifies the exact cast name before using the payload.
func findEffects(root, dir string, models map[int]string) *effectLibrary {
	folder := filepath.Join(root, effectFolder)
	base := cacheBase(root, dir, effectFolder)
	if base == "" {
		return nil
	}
	var index map[int]struct{ File string }
	raw, err := os.ReadFile(filepath.Join(folder, "report.json"))
	if err != nil || json.Unmarshal(raw, &index) != nil {
		return nil
	}
	lib := &effectLibrary{Base: base, Files: map[int]string{}}
	for id := range models {
		file := index[id].File
		if !effectName.MatchString(file) || !strings.HasPrefix(file, fmt.Sprintf("%d-", id)) {
			continue
		}
		stat, err := os.Stat(filepath.Join(folder, file))
		if err == nil && stat.Mode().IsRegular() && stat.Size() > 0 && stat.Size() <= 8<<20 {
			lib.Files[id] = file
		}
	}
	if len(lib.Files) == 0 {
		return nil
	}
	return lib
}

const modelPatch = "16.24"
const idleFolder = "assets-cache/idle/" + modelPatch + "/v2"
const effectFolder = "assets-cache/vfx/" + modelPatch + "/v1"

func cacheBase(root, dir, folder string) string {
	base, err := filepath.Rel(dir, filepath.Join(root, folder))
	if err != nil {
		return ""
	}
	return (&url.URL{Path: filepath.ToSlash(base) + "/"}).EscapedPath()
}

// A sandboxed local frame can pass inert model bytes to a file:// report even
// when the browser refuses local fetch. Neither document needs a network origin.
const packetHeader = `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; base-uri 'none'; form-action 'none'"><script `
const modelPrefix = packetHeader + `type="application/octet-stream" id="model">`
const effectPrefix = packetHeader + `type="application/json" id="effect">`
const modelSuffix = `</script><script>if(parent!==window)parent.postMessage(document.getElementById('model').textContent,'*')</script>`

func prepareIdle(file, destination, clip string) error {
	raw, err := os.ReadFile(file)
	if err != nil {
		return err
	}
	b, err := idleGLB(raw, clip)
	if err != nil {
		return err
	}
	f, err := os.CreateTemp(filepath.Dir(destination), ".idle-*")
	if err != nil {
		return err
	}
	defer os.Remove(f.Name())
	_, err = f.WriteString(modelPrefix)
	if err == nil {
		encoder := base64.NewEncoder(base64.StdEncoding, f)
		_, err = encoder.Write(b)
		if e := encoder.Close(); err == nil {
			err = e
		}
	}
	if err == nil {
		_, err = f.WriteString(modelSuffix)
	}
	if e := f.Close(); err == nil {
		err = e
	}
	if err != nil {
		return err
	}
	return os.Rename(f.Name(), destination)
}

func buildIdleLibrary(root, dir string, champions map[int]string) *idleLibrary {
	source := filepath.Join(root, "assets-cache", "glb", modelPatch)
	cache := filepath.Join(root, idleFolder)
	base := cacheBase(root, dir, idleFolder)
	if base == "" {
		return nil
	}
	var manifest struct {
		Skins map[string]struct{ RestingClip string }
	}
	raw, err := os.ReadFile(filepath.Join(source, "report.json"))
	if err != nil || json.Unmarshal(raw, &manifest) != nil || len(manifest.Skins) == 0 {
		return nil
	}
	if os.MkdirAll(cache, 0700) != nil {
		return nil
	}
	local := &idleLibrary{Base: base, Files: map[int]string{}}
	for id, alias := range champions {
		key := strings.ToLower(alias) + "_skin0"
		info, ok := manifest.Skins[key]
		if !ok || info.RestingClip == "" || filepath.Base(key) != key {
			continue
		}
		file := filepath.Join(source, key+".glb")
		stat, err := os.Stat(file)
		if err != nil || !stat.Mode().IsRegular() {
			continue
		}
		// The manifest can correct the resting pose without changing the GLB.
		name := fmt.Sprintf("%d-%x-%x-%08x.html", id, stat.Size(), stat.ModTime().UnixNano(), crc32.ChecksumIEEE([]byte(info.RestingClip)))
		dest := filepath.Join(cache, name)
		if cached, err := os.Stat(dest); err != nil || cached.Size() <= int64(len(modelPrefix)+len(modelSuffix)) {
			if err := prepareIdle(file, dest, info.RestingClip); err != nil {
				fmt.Printf("Skipped 3D model %s. %v\n", alias, err)
				continue
			}
		}
		local.Files[id] = name
	}
	if len(local.Files) == 0 {
		return nil
	}
	local.Effects = findEffects(root, dir, local.Files)
	return local
}

func libraryRoots() []string {
	exe, _ := os.Executable()
	wd, _ := os.Getwd()
	return []string{filepath.Dir(exe), wd}
}

func findIdleLibrary(dir string, champions map[int]string) *idleLibrary {
	abs, err := filepath.Abs(dir)
	if err != nil {
		return nil
	}
	for _, root := range libraryRoots() {
		if lib := buildIdleLibrary(root, abs, champions); lib != nil {
			fmt.Printf("Local 3D backgrounds available for %d champions.\n", len(lib.Files))
			if lib.Effects != nil {
				fmt.Printf("Local spell effects available for %d champions.\n", len(lib.Effects.Files))
			}
			return lib
		}
	}
	return nil
}
