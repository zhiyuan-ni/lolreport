package desktop

import (
	"aramreport/probe/annual"
	"bytes"
	"crypto/sha256"
	"net/http"
	"os"
	"path/filepath"
	"strings"
)

// Each opening gets a new address. Relative year links stay inside the same
// verified bundle, without exposing a filesystem path or the center API key.
type reportView struct {
	key, entry string
	bundle     *centerBundle
	assets     annual.ReaderAssets
}

func (h *reportCenter) presentFile(path string, sum [32]byte, profile string) {
	name := filepath.Base(path)
	h.present(&centerBundle{folder: filepath.Dir(path), files: map[string][32]byte{name: sum}}, name, profile)
}

func (h *reportCenter) present(bundle *centerBundle, name, profile string) {
	h.mu.Lock()
	defer h.mu.Unlock()
	h.view = &reportView{key: randomCode(32), entry: name, bundle: bundle}
	h.state.Job.Viewer = h.view.key
	if profile != "" {
		h.built = &builtReport{profile: profile, id: randomCode(12), path: filepath.Join(bundle.folder, name), sum: bundle.files[name]}
		h.state.Job.Output = h.built.id
	}
}

// An independent loopback origin lets reports use their own storage and inline
// scripts without granting them access to the launcher's DOM or session storage.
func (s *centerServer) serveReader(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("Referrer-Policy", "no-referrer")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("Content-Security-Policy", "frame-ancestors http://"+s.host+"; base-uri 'none'; form-action 'none'")
	if r.Host != s.readerHost || r.Method != http.MethodGet {
		w.WriteHeader(http.StatusForbidden)
		return
	}
	key, name, ok := strings.Cut(strings.TrimPrefix(r.URL.Path, "/"), "/")
	h := s.hub
	h.mu.Lock()
	v := h.view
	if !ok || v == nil || key != v.key {
		h.mu.Unlock()
		http.NotFound(w, r)
		return
	}
	assets := v.assets
	h.mu.Unlock()
	if file, asset := strings.CutPrefix(name, "stage/"); asset {
		data, err := assets.Read(file)
		if err != nil {
			http.NotFound(w, r)
			return
		}
		w.Header().Set("Content-Type", "text/plain; charset=utf-8")
		w.Write(data)
		return
	}
	if name == "" {
		name = v.entry
	}
	sum, exists := v.bundle.files[name]
	if !exists {
		http.NotFound(w, r)
		return
	}
	// Verify the same bytes we will send, including on a mode reload or year change.
	file := filepath.Join(v.bundle.folder, name)
	info, err := os.Lstat(file)
	if err != nil || !info.Mode().IsRegular() {
		http.NotFound(w, r)
		return
	}
	html, err := os.ReadFile(file)
	if err != nil || sha256.Sum256(html) != sum {
		http.Error(w, "The report has changed. Return to the app and open it again.", http.StatusConflict)
		return
	}
	// Change only the live response. Saved files and anonymous exports keep their
	// offline policy, including the original file-based stage loader.
	const local = "frame-src file:; connect-src 'none'"
	if bytes.Contains(html, []byte(local)) {
		assets = annual.ReadStageIndex(v.bundle.folder, html)
		h.mu.Lock()
		v.assets = assets
		h.mu.Unlock()
		html = bytes.Replace(html, []byte(local), []byte("connect-src 'self'"), 1)
	}
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.Write(html)
}
