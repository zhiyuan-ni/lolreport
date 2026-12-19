package desktop

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"testing"
)

func TestGettingStarted(t *testing.T) {
	t.Run("ARAM-233 detection exposes a safe status and never scans", func(t *testing.T) {
		h := newCenter(t.Context(), t.TempDir(), "", false)
		for code, issue := range map[string]error{"missing": errNoClient, "region": errUnsupportedRegion, "lobby": errWaitingForLobby, "permission": os.ErrPermission, "timeout": context.DeadlineExceeded, "unavailable": errors.New("internal")} {
			h.detect = func(context.Context) (*client, error) { return nil, fmt.Errorf("private-client-response: %w", issue) }
			s := waitJob(t, h, "refresh", centerRequest{})
			raw, _ := json.Marshal(s)
			if s.Detection != code || s.Job.Status != "done" || bytes.Contains(raw, []byte("private-client-response")) || len(s.Profiles) != 0 {
				t.Fatal("wrong client state", code)
			}
		}
		h.detect = nil
		if waitJob(t, h, "refresh", centerRequest{}).Detection != "offline" {
			t.Fatal("offline state missing")
		}
	})
	t.Run("ARAM-234 sample is standalone and isolated from real profiles", func(t *testing.T) {
		h := newCenter(t.Context(), t.TempDir(), "", true)
		h.detect = func(context.Context) (*client, error) {
			t.Error("sample attempted client detection")
			return nil, errNoClient
		}
		defer h.closeSamples()
		var path string
		h.open = func(file string) error { path = file; return nil }
		for _, lang := range []string{"en", "zh"} {
			s := waitJob(t, h, "sample", centerRequest{Language: lang})
			if s.Job.Status != "done" || filepath.Base(path) != "LOLReport-Sample.html" || len(s.Profiles) != 0 {
				t.Fatal("sample failed", s.Job)
			}
			raw, err := os.ReadFile(path)
			if err != nil {
				t.Fatal(err)
			}
			for _, want := range []string{`"Simulated":true`, `"Anonymous":true`, `"Language":"` + lang + `"`} {
				if !bytes.Contains(raw, []byte(want)) {
					t.Fatal("missing", want)
				}
			}
			for _, bad := range []string{`id="share-frame"`, `"IdleLibrary":`, `"Region":`, `"minute":`, h.root} {
				if bytes.Contains(raw, []byte(bad)) {
					t.Fatal("sample contains private context")
				}
			}
		}
		files, err := os.ReadDir(h.root)
		if err != nil || len(files) != 0 {
			t.Fatal("sample modified the archive")
		}
		h.closeSamples()
		if _, err := os.Stat(filepath.Dir(path)); !os.IsNotExist(err) {
			t.Fatal("sample not cleaned")
		}
	})
	t.Run("ARAM-235 sample requests reject invalid scope and handle browser failure", func(t *testing.T) {
		h := newCenter(t.Context(), t.TempDir(), "", true)
		defer h.closeSamples()
		for _, q := range []centerRequest{{}, {Language: "fr"}, {Language: "en", Profile: "other"}, {Language: "en", Source: "../other"}, {Language: "en", Year: 2026}} {
			if h.start("sample", q) {
				t.Fatal("invalid sample request accepted")
			}
		}
		h.open = func(string) error { return errors.New("private error") }
		if s := waitJob(t, h, "sample", centerRequest{Language: "en"}); s.Job.Problem != "browser" {
			t.Fatal("missing browser guidance")
		}
	})
}
