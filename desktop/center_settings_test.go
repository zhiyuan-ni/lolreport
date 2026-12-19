package desktop

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestDesktopSettings(t *testing.T) {
	t.Run("ARAM-237 portable preferences are bounded and strictly typed", func(t *testing.T) {
		root := t.TempDir()
		path := filepath.Join(root, settingsFile)
		if p, bad := readSettings(root); bad || p != defaultSettings() || p.Language != "en" || p.ReportLanguage != "match" || p.reportLanguage() != "en" {
			t.Fatal("missing defaults")
		}
		for _, input := range []string{"null", "{}", `{"Window":"--app=foreign"}`, strings.Repeat("x", 1025)} {
			if err := os.WriteFile(path, []byte(input), 0600); err != nil {
				t.Fatal(err)
			}
			if p, bad := readSettings(root); !bad || p != defaultSettings() {
				t.Fatal("bad settings accepted")
			}
			if s := newCenter(t.Context(), root, "", false).snapshot(); !s.SettingsIssue || s.Settings.Check != "manual" {
				t.Fatal("damaged settings enabled automatic detection")
			}
		}
		p := defaultSettings()
		p.Language = "zh"
		p.Check = "manual"
		p.Privacy = "anonymous"
		if err := writeSettings(root, p); err != nil {
			t.Fatal(err)
		}
		for _, field := range []string{"Language", "Check", "Stage", "Window", "Start", "Privacy", "Edition", "ReportLanguage"} {
			raw, _ := json.Marshal(p)
			var m map[string]string
			json.Unmarshal(raw, &m)
			m[field] = "../other"
			raw, _ = json.Marshal(m)
			var broken centerSettings
			json.Unmarshal(raw, &broken)
			if writeSettings(root, broken) == nil {
				t.Fatal("unexpected preference accepted", field)
			}
		}
		if saved, bad := readSettings(root); bad || saved != p || saved.reportLanguage() != "zh" {
			t.Fatal("lost existing settings")
		}
		files, _ := os.ReadDir(root)
		if len(files) != 1 {
			t.Fatal("unexpected settings files")
		}
	})
	t.Run("ARAM-238 authenticated settings reject foreign requests and unsafe destinations", func(t *testing.T) {
		h := newCenter(t.Context(), t.TempDir(), "", true)
		srv := &centerServer{hub: h, host: "127.0.0.1:19000", token: "test-token"}
		send := func(auth string, body []byte) int {
			r := httptest.NewRequest("POST", "http://"+srv.host+"/settings", bytes.NewReader(body))
			r.Header.Set("Authorization", "Bearer "+auth)
			r.Header.Set("Origin", "http://"+srv.host)
			w := httptest.NewRecorder()
			srv.ServeHTTP(w, r)
			return w.Code
		}
		p := defaultSettings()
		p.Window = "compact"
		body, _ := json.Marshal(map[string]any{"Settings": p})
		if send("", body) != 403 || send(srv.token, []byte(`{"Settings":{"Window":"invalid"}}`)) != 400 || send(srv.token, body) != 204 {
			t.Fatal("unexpected settings response")
		}
		if newCenter(t.Context(), h.root, "", true).snapshot().Settings != p {
			t.Fatal("restart lost window size")
		}
		h = newCenter(t.Context(), t.TempDir(), "", true)
		srv.hub = h
		if err := os.Mkdir(filepath.Join(h.root, settingsFile), 0700); err != nil {
			t.Fatal(err)
		}
		if send(srv.token, body) != 500 || h.snapshot().Settings != defaultSettings() {
			t.Fatal("write error changed state")
		}
	})
	t.Run("ARAM-239 manual launch indexes archives without probing the client", func(t *testing.T) {
		root, dir := historyWorkspace(t)
		if _, err := testHistory(t, dir).merge(t.Context(), []game{historyFixture(t, 1)}, nil); err != nil {
			t.Fatal(err)
		}
		p := defaultSettings()
		p.Check = "manual"
		if err := writeSettings(root, p); err != nil {
			t.Fatal(err)
		}
		h := newCenter(t.Context(), root, "", false)
		calls := 0
		h.detect = func(context.Context) (*client, error) { calls++; return nil, errNoClient }
		if s := waitJob(t, h, "startup", centerRequest{}); calls != 0 || s.Detection != "manual" || len(s.Profiles) != 1 || len(s.Profiles[0].Years) != 1 {
			t.Fatal("unexpected manual startup")
		}
		if s := waitJob(t, h, "refresh", centerRequest{}); calls != 1 || s.Detection != "missing" {
			t.Fatal("manual check unavailable")
		}
		offline := newCenter(t.Context(), root, "", true)
		if s := waitJob(t, offline, "startup", centerRequest{}); s.Detection != "offline" || offline.detect != nil {
			t.Fatal("offline override ignored")
		}
	})
	t.Run("ARAM-240 desktop presets honor the work area", func(t *testing.T) {
		for _, c := range []struct {
			name          string
			width, height int
		}{{"compact", 1040, 720}, {"standard", 1280, 860}, {"wide", 1560, 960}} {
			if w, h := windowSize(c.name, 1920, 1080); w != c.width || h != c.height {
				t.Fatal("incorrect window preset", c.name)
			}
			if w, h := windowSize(c.name, 970, 655); w != 946 || h != 631 {
				t.Fatal("window outside the desktop")
			}
		}
		icon, err := centerFiles.ReadFile("resources/LOLReport.ico")
		if err != nil || len(icon) < 166 || !bytes.Equal(icon[:6], []byte{0, 0, 1, 0, 10, 0}) {
			t.Fatal("bad icon resources")
		}
	})
	t.Run("ARAM-241 report language affects the cache and preserves private quick open", func(t *testing.T) {
		root, dir := historyWorkspace(t)
		if _, err := testHistory(t, dir).merge(t.Context(), []game{historyFixture(t, 1)}, nil); err != nil {
			t.Fatal(err)
		}
		h := newCenter(t.Context(), root, "", true)
		p := waitJob(t, h, "startup", centerRequest{}).Profiles[0]
		q := centerRequest{Profile: p.ID, Year: p.Years[0].Year}
		var opened string
		h.open = func(string) error { t.Error("opened a report externally"); return nil }
		for _, lang := range []string{"zh", "en"} {
			before := opened
			h.state.Settings.Language = lang
			h.state.Settings.Privacy = "anonymous"
			opened = viewedFile(t, h, waitJob(t, h, "open", q))
			if before == opened || !strings.HasPrefix(filepath.Base(opened), "LOLReport-") {
				t.Fatal("wrong output")
			}
			raw, err := os.ReadFile(opened)
			if err != nil || !bytes.Contains(raw, []byte(`"Language":"`+lang+`"`)) || !bytes.Contains(raw, []byte(`id="share-frame"`)) {
				t.Fatal("wrong report defaults")
			}
		}
	})
}
