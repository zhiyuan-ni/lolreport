package desktop

import (
	"aramreport/probe/annual"
	"context"
	"errors"
	"os"
	"path/filepath"
)

var errWaitingForLobby = errors.New("waiting for the League lobby")

// Only these public states reach the window. Never return client responses,
// installation paths or a local account identifier in troubleshooting text.
func detectionStatus(err error) string {
	switch {
	case err == nil:
		return "ready"
	case errors.Is(err, errNoClient):
		return "missing"
	case errors.Is(err, errWaitingForLobby):
		return "lobby"
	case errors.Is(err, errUnsupportedRegion):
		return "region"
	case errors.Is(err, os.ErrPermission):
		return "permission"
	case errors.Is(err, context.DeadlineExceeded):
		return "timeout"
	default:
		return "unavailable"
	}
}

// Samples never pass through the archive, import, profile or scan paths.
// Each request gets a fresh file, even if a previous preview was edited.
func (h *reportCenter) openSample(ctx context.Context, language string) string {
	dir, err := os.MkdirTemp("", "LOLReport-sample-")
	if err != nil {
		return "write"
	}
	path, err := annual.WriteSample(dir, language)
	if path != "" {
		h.samples = append(h.samples, path)
	}
	if err != nil {
		os.Remove(dir)
		return "render"
	}
	if ctx.Err() != nil {
		return "canceled"
	}
	sum, err := bundleHash(path)
	if err != nil {
		return "render"
	}
	h.presentFile(path, sum, "")
	return ""
}

func (h *reportCenter) closeSamples() {
	for _, path := range h.samples {
		os.Remove(path)
		os.Remove(filepath.Dir(path))
	}
	h.samples = nil
}
