package annual

import (
	"bytes"
	"encoding/base64"
	"encoding/binary"
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// Give the idle clip a nonzero index and shared accessors. The unused
// first view must disappear without changing any of the other byte ranges.
func exampleRig(t *testing.T, extra ...string) []byte {
	t.Helper()
	metadata := []byte(`{
 "asset":{"version":"2.0"},"nodes":[{}],"scenes":[{"nodes":[0]}],
 "animations":[{"name":"stop","channels":[{}],"samplers":[{"input":0,"output":0}]},
 {"name":"rest","channels":[{"sampler":0,"target":{"node":0,"path":"translation"}}],
 "samplers":[{"input":1,"output":2,"interpolation":"STEP"}]}],
 "skins":[{"joints":[0],"inverseBindMatrices":2}],
 "meshes":[{"primitives":[{"attributes":{"POSITION":2},"indices":1,"material":0}]}],
 "images":[{"bufferView":3,"mimeType":"image/png"}],
 "accessors":[{"bufferView":0},{"bufferView":1},{"bufferView":2}],
 "bufferViews":[{"buffer":0,"byteLength":4},{"buffer":0,"byteOffset":4,"byteLength":4},
 {"buffer":0,"byteOffset":8,"byteLength":4},{"buffer":0,"byteOffset":12,"byteLength":4}],
 "buffers":[{"byteLength":16}]}`)
	if len(extra) > 0 {
		metadata = bytes.Replace(metadata, []byte(`"animations":[`),
			[]byte(`"animations":[`+strings.Join(extra, ",")+","), 1)
	}
	for len(metadata)%4 != 0 {
		metadata = append(metadata, ' ')
	}
	data := make([]byte, 20)
	copy(data, "glTF")
	put := binary.LittleEndian.PutUint32
	put(data[4:], 2)
	put(data[12:], uint32(len(metadata)))
	copy(data[16:], "JSON")
	data = append(data, metadata...)
	data = append(data, "\x10\x00\x00\x00BIN\x00droptimeposeimap"...)
	put(data[8:], uint32(len(data)))
	return data
}

func TestReaderAssets(t *testing.T) {
	root := t.TempDir()
	t.Chdir(root)
	dir := filepath.Join(root, "reports", "preview")
	const model = "126-1-2-00000000.html"
	const effect = "126-0123456789abcdef.html"
	const clip = `{"clip":"spell1"}`
	rig := base64.StdEncoding.EncodeToString(exampleRig(t))
	write := func(folder, file, content string) {
		t.Helper()
		if err := os.MkdirAll(filepath.Join(root, folder), 0700); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(filepath.Join(root, folder, file), []byte(content), 0600); err != nil {
			t.Fatal(err)
		}
	}
	write(idleFolder, model, modelPrefix+rig+modelSuffix)
	write(effectFolder, effect, effectPrefix+clip+"</script><script>unexpected()</script>")
	lib := idleLibrary{Base: cacheBase(root, dir, idleFolder), Files: map[int]string{126: model, 1: "../other.html"},
		Effects: &effectLibrary{Base: cacheBase(root, dir, effectFolder), Files: map[int]string{126: effect}}}
	data, err := json.Marshal(map[string]any{"IdleLibrary": lib})
	if err != nil {
		t.Fatal(err)
	}
	html := `<script id="data" type="application/json">` + string(data) + "</script>"
	index := ReadStageIndex(dir, []byte(html))
	for file, want := range map[string]string{model: rig, effect: clip} {
		got, err := index.Read(file)
		if err != nil || string(got) != want {
			t.Fatal("expected only the payload", file, err)
		}
	}
	if len(index) != 2 || len(ReadStageIndex(root, []byte(html))) != 0 {
		t.Fatal("accepted a path outside the report's local cache")
	}
	write(effectFolder, effect, effectPrefix+"invalid</script>")
	for _, name := range []string{"../other.html", "127-1-2-00000000.html", effect} {
		if _, err := index.Read(name); err == nil {
			t.Fatal("accepted an unlisted or invalid asset", name)
		}
	}
}

func TestIdleLibrary(t *testing.T) {
	t.Run("ARAM-94 only available local effect pages for known models enter the index", func(t *testing.T) {
		root := t.TempDir()
		dir := filepath.Join(root, "reports", "preview")
		cache := filepath.Join(root, "assets-cache", "vfx", modelPatch, "v1")
		models := map[int]string{245: "ekko", 53: "blitzcrank", 126: "jayce", 142: "zoe"}
		if findEffects(root, dir, models) != nil {
			t.Fatal("an absent effect cache must be optional")
		}
		if err := os.MkdirAll(cache, 0700); err != nil {
			t.Fatal(err)
		}
		index := `{"245":{"file":"245-0123456789abcdef.html"},"53":{"file":"245-0123456789abcdef.html"},
			"126":{"file":"../126-0123456789abcdef.html"},"142":{"file":"142-0123456789abcdef.html"},
			"22":{"file":"22-0123456789abcdef.html"}}`
		for name, data := range map[string]string{
			"report.json": index, "245-0123456789abcdef.html": "effect", "22-0123456789abcdef.html": "unknown",
		} {
			if err := os.WriteFile(filepath.Join(cache, name), []byte(data), 0600); err != nil {
				t.Fatal(err)
			}
		}
		fx := findEffects(root, dir, models)
		if fx == nil || fx.Base != "../../assets-cache/vfx/"+modelPatch+"/v1/" ||
			len(fx.Files) != 1 || fx.Files[245] != "245-0123456789abcdef.html" {
			t.Fatal("unexpected effect index", fx)
		}
		if err := os.WriteFile(filepath.Join(cache, "report.json"), []byte("{"), 0600); err != nil {
			t.Fatal(err)
		}
		if findEffects(root, dir, models) != nil {
			t.Fatal("invalid effect manifest must be ignored")
		}
	})
	t.Run("ARAM-91 keep only the exact idle, one cast and a matching solo dance", func(t *testing.T) {
		clip := func(name string) string {
			return `{"name":"` + name + `","channels":[{"sampler":0,"target":{"node":0,"path":"translation"}}],"samplers":[{"input":0,"output":2,"interpolation":"STEP"}]}`
		}
		src := exampleRig(t, clip("hero_duo_dance_loop"), clip("hero_dance_intro"), clip("hero_dance"),
			clip("hero_ranged_spell4"), clip("hero_spell1"), clip("hero_spell1_to_idle"), clip("hero_dance_loop"))
		b, err := idleGLB(src, "rest")
		if err != nil {
			t.Fatal(err)
		}
		end := 20 + int(binary.LittleEndian.Uint32(b[12:]))
		var g struct{ Animations []rigAnimation }
		if err := json.Unmarshal(b[20:end], &g); err != nil {
			t.Fatal(err)
		}
		if len(g.Animations) != 3 || g.Animations[0].Name != "rest" || g.Animations[1].Name != "hero_spell1" ||
			g.Animations[2].Name != "hero_dance_loop" || string(b[end+8:]) != "timeposeimapdrop" {
			t.Fatal("wrong selection or duplicate buffer views")
		}
		for _, action := range g.Animations[1:] {
			s := action.Samplers[0]
			if s.Input != 2 || s.Output != 1 || s.Interpolation != "STEP" {
				t.Fatal("changed action keyframe references or interpolation")
			}
		}
		bad := strings.Replace(clip("hero_spell1"), `"output":2`, `"output":9`, 1)
		b, err = idleGLB(exampleRig(t, bad, clip("dance_cycle")), "rest")
		if err != nil || bytes.Contains(b, []byte("spell1")) || !bytes.Contains(b, []byte("dance_cycle")) || !bytes.Contains(b, []byte("rest")) {
			t.Fatal("broken optional clip affected the remaining actions", err)
		}
	})
	t.Run("ARAM-91 prefer sustained casts, matching stances and loop variants", func(t *testing.T) {
		g := rigDocument{Accessors: []json.RawMessage{[]byte(`{"max":[0.03]}`), []byte(`{"max":[1.45]}`)}}
		for _, name := range []string{"melee_idle", "melee_spell4", "melee_spell2_cast", "ranged_spell1", "dance_loop", "dance_loop_melee"} {
			input := "1"
			if name == "melee_spell4" {
				input = "0"
			}
			g.Animations = append(g.Animations, []byte(`{"name":"`+name+`","channels":[{}],"samplers":[{"input":`+input+`,"output":0}]}`))
		}
		clips, err := g.storyClips("melee_idle")
		if err != nil || clips[1].Name != "melee_spell2_cast" || clips[2].Name != "dance_loop_melee" {
			t.Fatal("unexpected stance or short pose", err)
		}
	})
	t.Run("ARAM-87 retain the graph idle, skin, image and referenced keyframes", func(t *testing.T) {
		src := exampleRig(t)
		b, err := idleGLB(src, "rest")
		if err != nil {
			t.Fatal(err)
		}
		end := 20 + int(binary.LittleEndian.Uint32(b[12:]))
		var g rigDocument
		if err := json.Unmarshal(b[20:end], &g); err != nil {
			t.Fatal(err)
		}
		if len(g.Animations) != 1 || !bytes.Contains(g.Animations[0], []byte(`"name":"rest"`)) ||
			!bytes.Contains(g.Animations[0], []byte(`"input":0,"output":1,"interpolation":"STEP"`)) ||
			len(g.Accessors) != 2 || g.Skins[0].Bind != 1 || *g.Images[0].View != 2 || len(g.Views) != 3 ||
			g.Meshes[0].Primitives[0].Attributes["POSITION"] != 1 || string(b[end+8:]) != "timeposeimap" {
			t.Fatal("wrong clip, byte range or rewritten reference")
		}
		if _, err := idleGLB(src, "absent"); err == nil {
			t.Fatal("a missing named idle must not silently play another clip")
		}
		for _, bad := range [][]byte{src[:7], src[:len(src)-1], bytes.Replace(src, []byte(`"byteOffset":12`), []byte(`"byteOffset":95`), 1), bytes.Replace(src, []byte(`"input":1`), []byte(`"input":9`), 1)} {
			if _, err := idleGLB(bad, "rest"); err == nil {
				t.Fatal("accepted a damaged GLB")
			}
		}
	})
	t.Run("ARAM-88 local cache is optional, relative, reusable and isolated per champion", func(t *testing.T) {
		root := t.TempDir()
		dir := filepath.Join(root, "reports", "example")
		skins := filepath.Join(root, "assets-cache", "glb", modelPatch)
		champions := map[int]string{53: "Blitzcrank", 142: "Zoe", 126: "Jayce"}
		if lib := buildIdleLibrary(root, dir, champions); lib != nil {
			t.Fatal("missing export must leave the illustration available")
		}
		if err := os.MkdirAll(skins, 0700); err != nil {
			t.Fatal(err)
		}
		files := map[string][]byte{
			"report.json":          []byte(`{"skins":{"blitzcrank_skin0":{"restingClip":"rest"},"zoe_skin0":{"restingClip":"rest"},"jayce_skin0":{"restingClip":"rest"}}}`),
			"blitzcrank_skin0.glb": exampleRig(t), "zoe_skin0.glb": []byte("bad file"),
		}
		for name, b := range files {
			if err := os.WriteFile(filepath.Join(skins, name), b, 0600); err != nil {
				t.Fatal(err)
			}
		}
		lib := buildIdleLibrary(root, dir, champions)
		if lib == nil || len(lib.Files) != 1 || !strings.HasPrefix(lib.Files[53], "53-") || !strings.HasPrefix(lib.Base, "../../assets-cache/idle/") {
			t.Fatal("unexpected local library", lib)
		}
		path := filepath.Join(dir, filepath.FromSlash(lib.Base), lib.Files[53])
		raw, err := os.ReadFile(path)
		if err != nil {
			t.Fatal(err)
		}
		wrapped := string(raw)
		if !strings.HasPrefix(wrapped, modelPrefix) || !strings.HasSuffix(wrapped, modelSuffix) {
			t.Fatal("invalid isolated model page")
		}
		b, err := base64.StdEncoding.DecodeString(strings.TrimSuffix(strings.TrimPrefix(wrapped, modelPrefix), modelSuffix))
		if err != nil || !bytes.HasSuffix(b, []byte("timeposeimap")) {
			t.Fatal("bad model payload")
		}
		before, _ := os.Stat(path)
		again := buildIdleLibrary(root, dir, champions)
		after, _ := os.Stat(path)
		if again.Files[53] != lib.Files[53] || !os.SameFile(before, after) {
			t.Fatal("unchanged model rebuilt")
		}
		changed := []byte(`{"skins":{"blitzcrank_skin0":{"restingClip":"stop"}}}`)
		if err := os.WriteFile(filepath.Join(skins, "report.json"), changed, 0600); err != nil {
			t.Fatal(err)
		}
		updated := buildIdleLibrary(root, dir, champions)
		if updated == nil || updated.Files[53] == lib.Files[53] {
			t.Fatal("ARAM-91 a different resting clip must invalidate the cached model")
		}
		if _, err := os.Stat(path); err != nil {
			t.Fatal("ARAM-91 a previous report lost its model", err)
		}
	})
}
