package desktop

import (
	"aramreport/probe/annual"
	"bytes"
	"context"
	"fmt"
	"os"
	"path/filepath"
)

// A result belongs to one profile and one live session. Never resolve a
// browser-supplied filename or reuse an arbitrary report directory.
type builtReport struct {
	profile, id, path string
	sum               [32]byte
}

func selectionSize(p centerProfile, options annual.ReportOptions) int {
	if p.ID == "" || p.Unavailable || !options.Valid() {
		return 0
	}
	for _, year := range p.Years {
		if year.Year != options.Year {
			continue
		}
		sizes := map[string]int{}
		for _, m := range year.Modes {
			sizes[m.Key] = m.Matches
		}
		total := 0
		for _, key := range options.Modes {
			if sizes[key] == 0 {
				return 0
			}
			total += sizes[key]
		}
		return total
	}
	return 0
}

func (h *reportCenter) buildSelection(ctx context.Context, p centerProfile, options annual.ReportOptions) string {
	db, err := loadHistory(ctx, h.root, p.key, "")
	if err != nil {
		return "archive"
	}
	defer db.Close()
	if db.region != p.Region {
		return "archive"
	}
	r, err := db.report(ctx, h.root, options.Year)
	if err != nil {
		return "archive"
	}
	want := map[string]bool{}
	for _, key := range options.Modes {
		want[key] = true
	}
	games := r.games[:0]
	for _, g := range r.games {
		if want[annual.ModeOf(g.Queue)] {
			games = append(games, g)
		}
	}
	r.games = games
	if len(games) != selectionSize(p, options) {
		return "stale"
	}
	if ctx.Err() != nil {
		return "canceled"
	}
	h.progress(scanProgress{Phase: "rendering", Matches: len(games)})
	var rows bytes.Buffer
	if r.writePlayers(&rows) != nil {
		return "render"
	}
	parent, err := dataDirectory(h.root, "reports", true)
	if err != nil {
		return "write"
	}
	folder, err := os.MkdirTemp(parent, fmt.Sprintf("LOLReport-%d-*", options.Year))
	if err != nil {
		return "write"
	}
	file, err := annual.BuildSelection(folder, p.Region, &rows, r.snapshot, options)
	if err != nil {
		if file != "" {
			os.Remove(file)
		}
		os.Remove(folder)
		return "render"
	}
	sum, err := bundleHash(file)
	if err != nil {
		return "write"
	}
	if ctx.Err() != nil {
		return "canceled"
	}
	result := &builtReport{profile: p.ID, id: randomCode(12), path: file, sum: sum}
	h.mu.Lock()
	h.built = result
	h.state.Job.Output = result.id
	h.mu.Unlock()
	if h.open(file) != nil {
		return "browser"
	}
	return ""
}

func (h *reportCenter) locateReport(result *builtReport) string {
	parent, err := dataDirectory(h.root, "reports", false)
	if err != nil {
		return "stale"
	}
	dir, err := dataDirectory(parent, filepath.Base(filepath.Dir(result.path)), false)
	if err != nil || dir != filepath.Dir(result.path) {
		return "stale"
	}
	if sum, err := bundleHash(result.path); err != nil || sum != result.sum {
		return "stale"
	}
	if h.open(dir) != nil {
		return "folder"
	}
	return ""
}
