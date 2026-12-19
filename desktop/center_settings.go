package desktop

import (
	"bytes"
	"encoding/json"
	"errors"
	"io"
	"os"
	"path/filepath"
	"slices"
)

const settingsFile = "LOLReport.settings.json"

// Keep the initial window inside the desktop work area. Leave room for
// borders and the taskbar even on short laptop displays.
func windowSize(preset string, width, height int) (int, int) {
	w, h := 1280, 860
	switch preset {
	case "compact":
		w, h = 1040, 720
	case "wide":
		w, h = 1560, 960
	}
	if width > 0 {
		w = min(w, max(1, width-24))
	}
	if height > 0 {
		h = min(h, max(1, height-24))
	}
	return w, h
}

// These portable defaults belong to the center, never to an account or export.
// Use closed sets of values so a stored preference can never supply a path,
// a command-line argument, a client endpoint or a player identifier.
type centerSettings struct {
	Language       string
	Stage          string
	Start          string
	Check          string
	Window         string
	Edition        string
	Privacy        string
	ReportLanguage string
}

func defaultSettings() centerSettings {
	return centerSettings{
		Language: "en", Stage: "auto", Start: "home", Check: "startup", Window: "standard",
		Edition: "highlights", Privacy: "private", ReportLanguage: "match",
	}
}

func (p centerSettings) valid() bool {
	return slices.Contains([]string{"zh", "en"}, p.Language) &&
		slices.Contains([]string{"auto", "art"}, p.Stage) &&
		slices.Contains([]string{"home", "years", "builder"}, p.Start) &&
		slices.Contains([]string{"startup", "manual"}, p.Check) &&
		slices.Contains([]string{"compact", "standard", "wide", "browser"}, p.Window) &&
		slices.Contains([]string{"highlights", "full"}, p.Edition) &&
		slices.Contains([]string{"private", "anonymous"}, p.Privacy) &&
		slices.Contains([]string{"match", "zh", "en"}, p.ReportLanguage)
}

func (p centerSettings) reportLanguage() string {
	if p.ReportLanguage == "match" {
		return p.Language
	}
	return p.ReportLanguage
}

func readSettings(root string) (centerSettings, bool) {
	path := filepath.Join(root, settingsFile)
	defaults := defaultSettings()
	st, err := os.Lstat(path)
	if errors.Is(err, os.ErrNotExist) {
		return defaults, false
	}
	if err != nil || !st.Mode().IsRegular() || st.Size() > 1024 {
		return defaults, true
	}
	f, err := os.Open(path)
	if err != nil {
		return defaults, true
	}
	defer f.Close()
	raw, err := io.ReadAll(io.LimitReader(f, 1025))
	if err != nil || len(raw) > 1024 {
		return defaults, true
	}
	dec := json.NewDecoder(bytes.NewReader(raw))
	dec.DisallowUnknownFields()
	var p centerSettings
	if dec.Decode(&p) != nil || dec.Decode(new(any)) != io.EOF || !p.valid() {
		return defaults, true
	}
	return p, false
}

// A failed write leaves the previous complete file and active defaults intact.
func writeSettings(root string, p centerSettings) error {
	if !p.valid() {
		return errors.New("invalid center settings")
	}
	if err := os.MkdirAll(root, 0700); err != nil {
		return err
	}
	path := filepath.Join(root, settingsFile)
	if st, err := os.Lstat(path); err == nil {
		if !st.Mode().IsRegular() {
			return errors.New("invalid settings file")
		}
	} else if !errors.Is(err, os.ErrNotExist) {
		return err
	}
	f, err := os.CreateTemp(root, ".lolreport-settings-")
	if err != nil {
		return err
	}
	defer os.Remove(f.Name())
	err = json.NewEncoder(f).Encode(p)
	if closeErr := f.Close(); err == nil {
		err = closeErr
	}
	if err != nil {
		return err
	}
	return os.Rename(f.Name(), path)
}
