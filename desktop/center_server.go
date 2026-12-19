package desktop

import (
	"aramreport/probe/annual"
	"context"
	"crypto/rand"
	"crypto/subtle"
	"embed"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"time"
)

//go:embed center/index.html center/*.js center/*.css resources/LOLReport.ico
var centerFiles embed.FS

// Keep the helper alive while a window is attached, including when a browser
// throttles timers in the background. A short gap permits a normal reload.
type centerServer struct {
	hub         *reportCenter
	host, token string
	readerHost  string
	mu          sync.Mutex
	windows     int
	expires     time.Time
}

func (s *centerServer) attached(w http.ResponseWriter, r *http.Request) {
	s.mu.Lock()
	s.windows++
	s.mu.Unlock()
	defer func() {
		s.mu.Lock()
		s.windows--
		s.expires = time.Now().Add(20 * time.Second)
		s.mu.Unlock()
	}()
	w.Header().Set("Content-Type", "text/plain")
	tick := time.NewTicker(6 * time.Second)
	defer tick.Stop()
	for {
		if _, err := io.WriteString(w, ".\n"); err != nil {
			return
		}
		if http.NewResponseController(w).Flush() != nil {
			return
		}
		select {
		case <-s.hub.ctx.Done():
			return
		case <-r.Context().Done():
			return
		case <-tick.C:
		}
	}
}

// Browser-selected files remain in memory. Accept only the private export
// columns or a single portable backup. Ignore the original filenames.
func readUpload(w http.ResponseWriter, r *http.Request, q *centerRequest) error {
	r.Body = http.MaxBytesReader(w, r.Body, maxTransfer+(1<<20))
	reader, err := r.MultipartReader()
	if err != nil {
		return err
	}
	q.files = inputFiles{}
	left := int64(maxTransfer)
	for {
		part, err := reader.NextPart()
		if err == io.EOF {
			break
		}
		if err != nil {
			return err
		}
		field := part.FormName()
		if field == "profile" {
			value, err := io.ReadAll(io.LimitReader(part, 13))
			if err != nil || len(value) > 12 || q.Profile != "" {
				return errProfile
			}
			q.Profile = string(value)
			continue
		}
		if field != "summary.json" && field != "players.csv" && field != "challenges.csv" && field != "backup.zip" {
			return errRow
		}
		if _, ok := q.files[field]; ok {
			return errRow
		}
		data, err := io.ReadAll(io.LimitReader(part, left+1))
		if err != nil || int64(len(data)) > left || len(data) == 0 {
			return errRow
		}
		left -= int64(len(data))
		q.files[field] = data
	}
	if q.files["backup.zip"] != nil && len(q.files) == 1 {
		q.Kind = "restore"
		return nil
	}
	if q.files["backup.zip"] == nil && q.files["players.csv"] != nil && q.files["summary.json"] != nil {
		q.Kind = "import"
		return nil
	}
	return errRow
}

func (s *centerServer) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Security-Policy", "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data:; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; frame-src http://"+s.readerHost)
	w.Header().Set("Referrer-Policy", "no-referrer")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("Cross-Origin-Resource-Policy", "same-origin")
	w.Header().Set("Cache-Control", "no-store")
	if r.Host != s.host {
		w.WriteHeader(http.StatusForbidden)
		return
	}
	if r.Method == http.MethodGet {
		centerStatic(w, r)
		return
	}
	if r.Method != http.MethodPost || r.Header.Get("Origin") != "http://"+s.host ||
		subtle.ConstantTimeCompare([]byte(r.Header.Get("Authorization")), []byte("Bearer "+s.token)) != 1 {
		w.WriteHeader(http.StatusForbidden)
		return
	}
	if r.URL.Path == "/live" {
		s.attached(w, r)
		return
	}
	var q centerRequest
	if r.URL.Path == "/preview" && strings.HasPrefix(r.Header.Get("Content-Type"), "multipart/form-data;") {
		if readUpload(w, r, &q) != nil {
			w.WriteHeader(http.StatusBadRequest)
			return
		}
	} else {
		body := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1024))
		body.DisallowUnknownFields()
		if body.Decode(&q) != nil || body.Decode(new(any)) != io.EOF {
			w.WriteHeader(http.StatusBadRequest)
			return
		}
	}
	h := s.hub
	switch r.URL.Path {
	case "/leave":
		h.mu.Lock()
		if h.view != nil && q.Source == s.readerURL(h.view.key) {
			h.view = nil
			h.state.Job.Viewer = ""
		}
		h.mu.Unlock()
		w.WriteHeader(http.StatusNoContent)
		return
	case "/settings":
		if q.Settings == nil || !q.Settings.valid() {
			w.WriteHeader(http.StatusBadRequest)
			return
		}
		h.mu.Lock()
		defer h.mu.Unlock()
		if h.cancel != nil || h.ctx.Err() != nil {
			w.WriteHeader(http.StatusConflict)
			return
		}
		if writeSettings(h.root, *q.Settings) != nil {
			w.WriteHeader(http.StatusInternalServerError)
			return
		}
		h.state.Settings = *q.Settings
		h.state.SettingsIssue = false
		w.WriteHeader(http.StatusNoContent)
		return
	case "/model":
		if q.Hero <= 0 {
			w.WriteHeader(http.StatusBadRequest)
			return
		}
		model, err := annual.CenterModel(h.root, q.Hero)
		if err != nil {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		w.Header().Set("Content-Type", "model/gltf-binary")
		w.Write(model)
		return
	case "/discard":
		h.mu.Lock()
		if h.plan != nil && q.Proof == h.plan.preview.Proof {
			h.plan = nil
			h.state.Job.Preview = nil
		}
		h.mu.Unlock()
		w.WriteHeader(http.StatusNoContent)
		return
	case "/cancel":
		if !h.stopScan() {
			w.WriteHeader(http.StatusConflict)
			return
		}
	case "/state":
	case "/refresh", "/scan", "/open", "/recent", "/sample", "/compose", "/locate", "/library", "/backup", "/preview", "/apply", "/folder":
		if !h.start(r.URL.Path[1:], q) {
			w.WriteHeader(http.StatusConflict)
			return
		}
	default:
		http.NotFound(w, r)
		return
	}
	state := h.snapshot()
	if state.Job.Viewer != "" {
		state.Job.Viewer = s.readerURL(state.Job.Viewer)
	}
	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(state)
}

func (s *centerServer) readerURL(key string) string {
	return "http://" + s.readerHost + "/" + key + "/"
}

func centerStatic(w http.ResponseWriter, r *http.Request) {
	path := r.URL.Path
	var payload []byte
	var err error
	mime := "image/webp"
	switch path {
	case "/favicon.ico":
		mime = "image/x-icon"
		payload, err = centerFiles.ReadFile("resources/LOLReport.ico")
	case "/":
		mime = "text/html; charset=utf-8"
		payload, err = centerFiles.ReadFile("center/index.html")
	case "/app.js", "/data.js", "/builder.js", "/welcome.js", "/settings.js":
		mime = "text/javascript"
		payload, err = centerFiles.ReadFile("center" + path)
	case "/style.css", "/data.css", "/builder.css", "/welcome.css", "/settings.css":
		mime = "text/css"
		payload, err = centerFiles.ReadFile("center" + path)
	case "/stage.js", "/poro.webp", "/opening.webp", "/outfit.woff2":
		if path == "/stage.js" {
			mime = "text/javascript"
		}
		if path == "/outfit.woff2" {
			mime = "font/woff2"
		}
		payload, err = annual.CenterAsset(path[1:], 0)
	default:
		kind, number, _ := strings.Cut(strings.TrimPrefix(path, "/"), "/")
		id, e := strconv.Atoi(number)
		if e != nil || id <= 0 || (kind != "art" && kind != "portrait") {
			http.NotFound(w, r)
			return
		}
		payload, err = annual.CenterAsset(kind, id)
	}
	if err != nil {
		http.NotFound(w, r)
		return
	}
	w.Header().Set("Content-Type", mime)
	w.Write(payload)
}

func runCenter(parent context.Context, root, dir string, offline, noWindow bool) error {
	root, err := filepath.Abs(root)
	if err != nil {
		return err
	}
	listener, err := net.Listen("tcp4", "127.0.0.1:0")
	if err != nil {
		return err
	}
	defer listener.Close()
	reader, err := net.Listen("tcp4", "127.0.0.1:0")
	if err != nil {
		return err
	}
	defer reader.Close()
	ctx, cancel := context.WithCancel(parent)
	defer cancel()
	hub := newCenter(ctx, root, dir, offline)
	var secret [32]byte
	rand.Read(secret[:])
	handler := &centerServer{hub: hub, host: listener.Addr().String(), readerHost: reader.Addr().String(), token: hex.EncodeToString(secret[:]), expires: time.Now().Add(90 * time.Second)}
	localServer := func(routes http.Handler) *http.Server {
		return &http.Server{Handler: routes, ReadHeaderTimeout: 5 * time.Second, ReadTimeout: 10 * time.Second, IdleTimeout: 30 * time.Second, MaxHeaderBytes: 8192}
	}
	server := localServer(handler)
	viewer := localServer(http.HandlerFunc(handler.serveReader))
	done := make(chan error, 2)
	if noWindow {
		hub.open = func(path string) error { fmt.Println("Annual recap", path); return nil }
	}
	window := hub.snapshot().Settings.Window
	hub.start("startup", centerRequest{})
	go func() { done <- server.Serve(listener) }()
	go func() { done <- viewer.Serve(reader) }()
	defer func() {
		// Synchronize with start before waiting for the last worker.
		hub.mu.Lock()
		cancel()
		hub.mu.Unlock()
		server.Close()
		viewer.Close()
		hub.workers.Wait()
		hub.closeSamples()
	}()
	// The fragment never enters HTTP requests or referrers.
	address := "http://" + handler.host + "/#" + handler.token

	if noWindow {
		fmt.Println(address)
	} else if err = launchCenter(address, window); err != nil {
		return err
	}
	tick := time.NewTicker(time.Second)
	defer tick.Stop()
	for {
		select {
		case <-ctx.Done():
			return nil
		case err := <-done:
			if errors.Is(err, http.ErrServerClosed) {
				return nil
			}
			return err
		case now := <-tick.C:
			handler.mu.Lock()
			expired := handler.windows == 0 && now.After(handler.expires)
			handler.mu.Unlock()
			if expired {
				return nil
			}
		}
	}
}
