package annual

import (
	"bytes"
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestBuildSelection(t *testing.T) {
	const socialName = "Private player <example>"
	const skipped = "Outside the selected modes"
	social := func() *SocialSnapshot {
		return &SocialSnapshot{
			Names:   []Contact{{Name: socialName, Friend: true}, {Name: skipped, Friend: true}},
			Matches: map[int64]Roster{500000001: {Allies: []int{0}, Enemies: []int{}}, 500000002: {Allies: []int{1}, Enemies: []int{}}, 500000003: {Allies: []int{0}, Enemies: []int{}}},
			Guests:  map[int64][]int{500000001: {6, 7}, 500000002: {6}, 500000003: {-7}},
		}
	}
	src := strings.Split(sampleCSV, "\n")[0] + ",queue\n" +
		"500000001,2025-12-31T23:10:00Z,self,22,3118,4005,0,0,0,0,0,0,0,0,0,0,0,450\n" +
		"500000002,2026-03-08T10:00:00Z,self,35,3118,4005,0,0,0,0,0,0,0,0,0,0,0,2400\n" +
		"500000003,2026-03-09T12:53:00Z,self,126,3118,4005,0,0,0,0,0,0,0,0,0,0,0,440\n" +
		"500000004,2026-03-10T12:34:00Z,self,53,3118,4005,0,0,0,0,0,0,0,0,0,0,0,3100\n" +
		"500000005,2025-03-08T10:15:00Z,self,35,3118,4005,0,0,0,0,0,0,0,0,0,0,0,450\n"
	opts := ReportOptions{Year: 2026, Modes: []string{"ranked", "aram"}, Edition: "full", Language: "en", Privacy: "private"}
	t.Run("ARAM-227 restrict year and modes before standings, contacts and repeat visits", func(t *testing.T) {
		dir := t.TempDir()
		path, err := BuildSelection(dir, "EUW1", strings.NewReader(src), social(), opts)
		if err != nil {
			t.Fatal(err)
		}
		raw, s := readSelection(t, path)
		var d recap
		if err = json.Unmarshal(raw, &d); err != nil {
			t.Fatal(err)
		}
		if d.Year != 2026 || len(d.Games) != 2 || len(d.Queues) != 2 || len(d.Modes) != 2 || d.Games[1].Date != "2026-01-01" ||
			d.Games[0].Minute != 53 || d.Games[1].Queue != 450 || d.Games[0].Queue != 440 || d.Language != "en" || d.Edition != "full" || d.Region != "EUW1" {
			t.Fatal("unexpected report contents")
		}
		if len(d.Contacts) != 1 || d.Contacts[0].Name != socialName || len(d.Games[0].Guests) != 1 || len(d.Games[1].Guests) != 1 ||
			d.Games[1].Guests[0] != 1 || d.Games[0].Guests[0] != -1 || !bytes.Contains(s, []byte(`id="share-frame"`)) || bytes.Contains(s, []byte(skipped)) {
			t.Fatal("contact isolation failed")
		}
		if f := filepath.Base(path); f != "LOLReport-2026-mixed-full-private.html" {
			t.Fatal("wrong output", f)
		}
	})
	t.Run("ARAM-228 standalone anonymous output omits personal and local metadata", func(t *testing.T) {
		dir := t.TempDir()
		o := opts
		o.Privacy = "anonymous"
		o.Modes = []string{"aram"}
		o.Edition = "highlights"
		o.Language = "zh"
		path, err := BuildSelection(dir, "EUN1", strings.NewReader(src), social(), o)
		if err != nil {
			t.Fatal(err)
		}
		raw, s := readSelection(t, path)
		for _, key := range []string{"name", "minute", "Region", "IdleLibrary", "Comparison", "ComparisonRefs", "Years", "gameId"} {
			if bytes.Contains(raw, []byte(`"`+key+`":`)) {
				t.Fatal("unexpected metadata", key)
			}
		}
		for _, key := range []string{"Private player", skipped, `id="share-frame"`, "frame-src file:", "500000001", "EUN1", "assets-cache/"} {
			if bytes.Contains(s, []byte(key)) {
				t.Fatal("unexpected private content", key)
			}
		}
		var payload struct {
			Anonymous         bool
			Edition, Language string
			Games             []match
			Contacts          []Contact
			Modes             []modeView
		}
		if err = json.Unmarshal(raw, &payload); err != nil || !payload.Anonymous || len(payload.Games) != 1 || len(payload.Modes) != 1 || payload.Modes[0].Key != "aram" ||
			len(payload.Contacts) != 1 || !payload.Contacts[0].Friend || payload.Contacts[0].Name != "" || payload.Language != "zh" || payload.Edition != "highlights" {
			t.Fatal("invalid anonymous payload", err)
		}
		if files, e := os.ReadDir(dir); e != nil || len(files) != 1 || files[0].Name() != "LOLReport-2026-aram-highlights-anonymous.html" {
			t.Fatal("unexpected extra files")
		}
	})
	t.Run("ARAM-229 fail closed on missing modes, malformed choices and unsatisfied periods", func(t *testing.T) {
		dir := t.TempDir()
		for _, change := range []func(*ReportOptions){
			func(o *ReportOptions) { o.Year = 2023 }, func(o *ReportOptions) { o.Edition = "../full" }, func(o *ReportOptions) { o.Privacy = "masked" },
			func(o *ReportOptions) { o.Language = "other" }, func(o *ReportOptions) { o.Modes = nil }, func(o *ReportOptions) { o.Modes = []string{"aram", "aram"} },
			func(o *ReportOptions) { o.Modes = []string{"ranked", "custom"} }, func(o *ReportOptions) { o.Modes = []string{"ranked", "arena"} },
		} {
			o := opts
			change(&o)
			if _, err := BuildSelection(dir, "EUW1", strings.NewReader(src), nil, o); err == nil {
				t.Fatal("invalid selection accepted", o)
			}
		}
		if files, e := os.ReadDir(dir); e != nil || len(files) != 0 {
			t.Fatal("failed selection left a report")
		}
	})
}

func readSelection(t *testing.T, path string) ([]byte, []byte) {
	t.Helper()
	raw, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	_, rest, ok := bytes.Cut(raw, []byte(`<script id="data" type="application/json">`))
	payload, _, end := bytes.Cut(rest, []byte("</script>"))
	if !ok || !end || !json.Valid(payload) {
		t.Fatal("bad report template")
	}
	return payload, raw
}
