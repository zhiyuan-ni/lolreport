package annual

import (
	"encoding/binary"
	"encoding/json"
	"errors"
	"maps"
	"regexp"
	"slices"
	"strings"
)

// Copy only byte ranges reachable from the selected clips, mesh and textures.
type rigDocument struct {
	Asset          json.RawMessage `json:"asset"`
	ExtensionsUsed []string        `json:"extensionsUsed,omitempty"`
	Scene          int             `json:"scene"`
	Scenes         json.RawMessage `json:"scenes"`
	Nodes          json.RawMessage `json:"nodes"`
	Textures       json.RawMessage `json:"textures"`
	Materials      json.RawMessage `json:"materials"`
	Samplers       json.RawMessage `json:"samplers,omitempty"`
	Meshes         []struct {
		Name       string `json:"name,omitempty"`
		Primitives []struct {
			Attributes map[string]int `json:"attributes"`
			Indices    int            `json:"indices"`
			Material   int            `json:"material"`
		} `json:"primitives"`
	} `json:"meshes"`
	Skins []struct {
		Name     string `json:"name,omitempty"`
		Joints   []int  `json:"joints"`
		Skeleton *int   `json:"skeleton,omitempty"`
		Bind     int    `json:"inverseBindMatrices"`
	} `json:"skins"`
	Images []struct {
		Name string `json:"name,omitempty"`
		MIME string `json:"mimeType"`
		View *int   `json:"bufferView"`
	} `json:"images"`
	Animations []json.RawMessage `json:"animations"`
	Accessors  []json.RawMessage `json:"accessors"`
	Views      []struct {
		Buffer int `json:"buffer"`
		Offset int `json:"byteOffset"`
		Size   int `json:"byteLength"`
		Stride int `json:"byteStride,omitempty"`
		Target int `json:"target,omitempty"`
	} `json:"bufferViews"`
	Buffers []struct {
		Size int    `json:"byteLength"`
		URI  string `json:"uri,omitempty"`
	} `json:"buffers"`
}

var errRig = errors.New("invalid or unsupported champion GLB")

type rigAnimation struct {
	Name     string          `json:"name"`
	Channels json.RawMessage `json:"channels"`
	Samplers []struct {
		Input         int    `json:"input"`
		Output        int    `json:"output"`
		Interpolation string `json:"interpolation,omitempty"`
	} `json:"samplers"`
}

var (
	danceName      = regexp.MustCompile(`(^|_)dance[0-9]*(_?(loop|cycle|60fps))?(_[0-9]+|_melee)?$`)
	spellName      = regexp.MustCompile(`(?:^|_)spell([1-4])(_?(?:cast|fire|0|base|q)|_[ab])?$`)
	transitionName = regexp.MustCompile(`(^|_)(duo|to|run)_`)
	stanceName     = regexp.MustCompile(`(^|_)(melee|ranged|biped|passive|float)(_|$)`)
)

func stance(name string) string {
	if m := stanceName.FindStringSubmatch(name); m != nil {
		return m[2]
	}
	return ""
}

func (g *rigDocument) castScore(clip rigAnimation, match []string) int {
	// Prefer a readable full cast, then the ultimate or first ability.
	// The exporter stores clip duration in the time accessor's maximum.
	var times struct{ Max []float64 }
	input := clip.Samplers[0].Input
	if input < 0 || input >= len(g.Accessors) || json.Unmarshal(g.Accessors[input], &times) != nil {
		return 0
	}
	score := strings.Index("3214", match[1]) * 2
	if match[2] == "" {
		score++
	}
	if len(times.Max) > 0 {
		switch {
		case times.Max[0] >= 1:
			score += 16
		case times.Max[0] >= .5:
			score += 8
		}
	}
	return score
}

// Keep the exact graph idle first. Prefer a solo dance loop and a complete
// cast over transitions, alternate stances and very short wind-up poses.
func (g *rigDocument) storyClips(resting string) ([]rigAnimation, error) {
	var idle, spell, dance rigAnimation
	form := stance(strings.ToLower(resting))
	bestSpell, bestDance := 0, 0
	for _, raw := range g.Animations {
		var entry struct{ Name string }
		if err := json.Unmarshal(raw, &entry); err != nil {
			return nil, err
		}
		name := strings.ToLower(entry.Name)
		isIdle := entry.Name == resting || (resting == "" && idle.Name == "")
		match := spellName.FindStringSubmatch(name)
		if !isIdle && (transitionName.MatchString(name) || (match == nil && !danceName.MatchString(name))) {
			continue
		}
		var clip rigAnimation
		if json.Unmarshal(raw, &clip) != nil || len(clip.Samplers) == 0 || len(clip.Channels) == 0 {
			continue
		}
		if isIdle {
			idle = clip
			continue
		}
		score := 1
		if stance(name) == form {
			score += 32
		}
		if match == nil {
			if strings.Contains(name, "loop") || strings.Contains(name, "cycle") {
				score += 10
			}
			if score > bestDance {
				dance, bestDance = clip, score
			}
			continue
		}
		score += g.castScore(clip, match)
		if score > bestSpell {
			spell, bestSpell = clip, score
		}
	}
	if idle.Name == "" {
		return nil, errRig
	}
	return []rigAnimation{idle, spell, dance}, nil
}

func idleGLB(src []byte, resting string) ([]byte, error) {
	u32 := binary.LittleEndian.Uint32
	if len(src) < 28 || string(src[:4]) != "glTF" || u32(src[4:]) != 2 || int(u32(src[8:])) != len(src) || string(src[16:20]) != "JSON" {
		return nil, errRig
	}
	n := 20 + int(u32(src[12:]))
	if n < 20 || n > len(src)-8 || string(src[n+4:n+8]) != "BIN\x00" || int(u32(src[n:])) != len(src)-n-8 {
		return nil, errRig
	}
	var g rigDocument
	if err := json.Unmarshal(src[20:n], &g); err != nil {
		return nil, err
	}
	bin := src[n+8:]
	if len(g.Buffers) != 1 || g.Buffers[0].URI != "" || g.Buffers[0].Size > len(bin) || len(g.Skins) == 0 || len(g.Meshes) == 0 || len(g.Animations) == 0 || len(g.Images) == 0 {
		return nil, errRig
	}
	clips, err := g.storyClips(resting)
	if err != nil {
		return nil, err
	}

	views, accessors := g.Views, g.Accessors
	g.Views, g.Accessors = nil, nil
	var packed []byte
	moved := map[int]int{}
	view := func(id int) (int, error) {
		if i, ok := moved[id]; ok {
			return i, nil
		}
		if id < 0 || id >= len(views) {
			return 0, errRig
		}
		v := views[id]
		if v.Buffer != 0 || v.Offset < 0 || v.Size <= 0 || v.Size > len(bin)-v.Offset {
			return 0, errRig
		}
		i := len(g.Views)
		moved[id] = i
		start := len(packed)
		packed = append(packed, bin[v.Offset:v.Offset+v.Size]...)
		for len(packed)%4 != 0 {
			packed = append(packed, 0)
		}
		v.Offset = start
		g.Views = append(g.Views, v)
		return i, nil
	}
	indexes := map[int]int{}
	remap := func(id int) (int, error) {
		if i, ok := indexes[id]; ok {
			return i, nil
		}
		if id < 0 || id >= len(accessors) {
			return 0, errRig
		}
		var a map[string]json.RawMessage
		var vi int
		if json.Unmarshal(accessors[id], &a) != nil || a["sparse"] != nil || json.Unmarshal(a["bufferView"], &vi) != nil {
			return 0, errRig
		}
		next, err := view(vi)
		if err != nil {
			return 0, err
		}
		a["bufferView"], _ = json.Marshal(next)
		raw, err := json.Marshal(a)
		if err != nil {
			return 0, err
		}
		i := len(g.Accessors)
		indexes[id] = i
		g.Accessors = append(g.Accessors, raw)
		return i, nil
	}
	for _, m := range g.Meshes {
		for j := range m.Primitives {
			p := &m.Primitives[j]
			i, err := remap(p.Indices)
			if err != nil {
				return nil, err
			}
			p.Indices = i
			for _, key := range slices.Sorted(maps.Keys(p.Attributes)) {
				next, err := remap(p.Attributes[key])
				if err != nil {
					return nil, err
				}
				p.Attributes[key] = next
			}
		}
	}
	for i, s := range g.Skins {
		next, err := remap(s.Bind)
		if err != nil {
			return nil, err
		}
		g.Skins[i].Bind = next
	}
	for _, im := range g.Images {
		if im.View == nil {
			return nil, errRig
		}
		i, err := view(*im.View)
		if err != nil {
			return nil, err
		}
		*im.View = i
	}
	g.Animations = nil
	for _, clip := range clips {
		if clip.Name == "" {
			continue
		}
		for i, s := range clip.Samplers {
			if clip.Samplers[i].Input, err = remap(s.Input); err != nil {
				break
			}
			if clip.Samplers[i].Output, err = remap(s.Output); err != nil {
				break
			}
		}
		if err != nil {
			if len(g.Animations) == 0 {
				return nil, err
			}
			continue // A damaged optional clip must not disable the idle.
		}
		b, err := json.Marshal(clip)
		if err != nil {
			return nil, err
		}
		g.Animations = append(g.Animations, b)
	}
	g.Buffers[0].Size = len(packed)
	meta, err := json.Marshal(g)
	if err != nil {
		return nil, err
	}
	for len(meta)%4 != 0 {
		meta = append(meta, ' ')
	}
	out := make([]byte, 28+len(meta)+len(packed))
	copy(out, src[:20])
	put := binary.LittleEndian.PutUint32
	put(out[8:], uint32(len(out)))
	put(out[12:], uint32(len(meta)))
	copy(out[20:], meta)
	tail := out[20+len(meta):]
	put(tail, uint32(len(packed)))
	copy(tail[4:], "BIN\x00")
	copy(tail[8:], packed)
	return out, nil
}
