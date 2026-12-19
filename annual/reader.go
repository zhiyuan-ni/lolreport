package annual

import (
	"bytes"
	"encoding/json"
	"io"
	"io/fs"
	"os"
	"path/filepath"
	"regexp"
)

type stageSource struct {
	root, folder string
	effect       bool
}

// ReaderAssets is scoped to the private report currently in the app window.
type ReaderAssets map[string]stageSource

var idleName = regexp.MustCompile(`^[0-9]+-[0-9a-f]+-[0-9a-f]+-[0-9a-f]{8}\.html$`)

// ReadStageIndex accepts only the two cache locations used by findIdleLibrary.
// The standalone HTML needs relative paths, but the window only needs filenames.
func ReadStageIndex(dir string, html []byte) ReaderAssets {
	_, data, ok := bytes.Cut(html, []byte(`<script id="data" type="application/json">`))
	if !ok {
		return nil
	}
	data, _, ok = bytes.Cut(data, []byte("</script>"))
	var report struct{ IdleLibrary *idleLibrary }
	if !ok || json.Unmarshal(data, &report) != nil || report.IdleLibrary == nil {
		return nil
	}
	lib := report.IdleLibrary
	files := ReaderAssets{}
	add := func(base, folder string, names map[int]string, pattern *regexp.Regexp, effect bool) {
		for _, root := range libraryRoots() {
			if cacheBase(root, dir, folder) != base || base == "" {
				continue
			}
			for _, name := range names {
				if pattern.MatchString(name) {
					files[name] = stageSource{root, folder, effect}
				}
			}
			return
		}
	}
	add(lib.Base, idleFolder, lib.Files, idleName, false)
	if fx := lib.Effects; fx != nil {
		add(fx.Base, effectFolder, fx.Files, effectName, true)
	}
	return files
}

// Return the inert packet, never the surrounding cached HTML or scripts.
func (files ReaderAssets) Read(name string) ([]byte, error) {
	source, found := files[name]
	if !found {
		return nil, fs.ErrNotExist
	}
	root, err := os.OpenRoot(source.root)
	if err != nil {
		return nil, err
	}
	defer root.Close()
	file, err := root.Open(filepath.Join(source.folder, name))
	if err != nil {
		return nil, err
	}
	defer file.Close()
	limit := int64(96 << 20)
	prefix := modelPrefix
	if source.effect {
		limit = 8 << 20
		prefix = effectPrefix
	}
	info, err := file.Stat()
	if err != nil || !info.Mode().IsRegular() || info.Size() > limit {
		return nil, fs.ErrInvalid
	}
	raw, err := io.ReadAll(io.LimitReader(file, limit+1))
	if err != nil || int64(len(raw)) > limit || !bytes.HasPrefix(raw, []byte(prefix)) {
		return nil, fs.ErrInvalid
	}
	payload, _, ok := bytes.Cut(raw[len(prefix):], []byte("</script>"))
	if !ok || (source.effect && !json.Valid(payload)) || (!source.effect && !bytes.HasPrefix(payload, []byte("Z2xURg"))) {
		return nil, fs.ErrInvalid
	}
	return payload, nil
}
