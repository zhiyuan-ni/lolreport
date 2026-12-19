package desktop

import (
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestReportReader(t *testing.T) {
	dir := t.TempDir()
	h := newCenter(t.Context(), dir, "", true)
	s := &centerServer{hub: h, host: "127.0.0.1:19000", readerHost: "127.0.0.1:19001", token: "test-token"}
	bundle := &centerBundle{folder: dir, files: map[string][32]byte{}}
	write := func(name, contents string) {
		t.Helper()
		if err := os.WriteFile(filepath.Join(dir, name), []byte(contents), 0600); err != nil {
			t.Fatal(err)
		}
	}
	for _, name := range []string{"2025.html", "2026.html"} {
		write(name, name)
		sum, err := bundleHash(filepath.Join(dir, name))
		if err != nil {
			t.Fatal(err)
		}
		bundle.files[name] = sum
	}
	write("unlisted.html", "untrusted")
	get := func(url string, status int) string {
		t.Helper()
		w := httptest.NewRecorder()
		s.serveReader(w, httptest.NewRequest(http.MethodGet, url, nil))
		if w.Code != status || w.Header().Get("Cache-Control") != "no-store" ||
			!strings.Contains(w.Header().Get("Content-Security-Policy"), "frame-ancestors http://"+s.host+";") {
			t.Fatal("unexpected reader response", w.Code)
		}
		return w.Body.String()
	}
	leave := func(url string) {
		t.Helper()
		r := httptest.NewRequest(http.MethodPost, "http://"+s.host+"/leave", strings.NewReader(`{"Source":"`+url+`"}`))
		r.Header.Set("Authorization", "Bearer "+s.token)
		r.Header.Set("Origin", "http://"+s.host)
		w := httptest.NewRecorder()
		s.ServeHTTP(w, r)
		if w.Code != http.StatusNoContent {
			t.Fatal("could not close report")
		}
	}
	h.present(bundle, "2025.html", "profile")
	first := s.readerURL(h.snapshot().Job.Viewer)
	if get(first, 200) != "2025.html" || get(first+"2026.html", 200) != "2026.html" {
		t.Fatal("incorrect report year")
	}
	get(strings.Replace(first, s.readerHost, "example.org", 1), 403)
	get(s.readerURL("wrong"), 404)
	for _, path := range []string{"unlisted.html", "stage/2025.html", "../2025.html", "private-cache/history.sqlite"} {
		get(first+path, 404)
	}
	h.present(bundle, "2026.html", "profile")
	second := s.readerURL(h.snapshot().Job.Viewer)
	get(first, 404)
	leave(first)
	get(second, 200)
	write("2025.html", "untrusted")
	if strings.Contains(get(second+"2025.html", 409), "untrusted") {
		t.Fatal("served altered report")
	}
	leave(second)
	get(second, 404)
	if h.snapshot().Job.Viewer != "" || h.snapshot().Job.Output == "" {
		t.Fatal("closing the reader should preserve only the folder handle")
	}
}
