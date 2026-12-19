package annual

import (
	"io/fs"
	"regexp"
	"testing"
)

func TestViewerFilesMatchTemplate(t *testing.T) {
	page, err := assets.ReadFile("viewer/page.html")
	if err != nil {
		t.Fatal(err)
	}
	slots := map[string]bool{}
	for _, key := range regexp.MustCompile(`__[A-Z][A-Z0-9_]*?__`).FindAllString(string(page), -1) {
		slots[key] = true
	}
	// writeHTML inserts these after the static template has been assembled.
	for _, key := range []string{"__DATA__", "__SHARE_FRAME__"} {
		if !slots[key] {
			t.Errorf("missing report slot %s", key)
		}
		delete(slots, key)
	}
	used := map[string]bool{}
	for key, path := range viewerFiles {
		if !slots[key] {
			t.Errorf("no template slot %s for %s", key, path)
		}
		if _, err := fs.Stat(assets, path); err != nil {
			t.Errorf("%s: %v", key, err)
		}
		delete(slots, key)
		used[path] = true
	}
	for key := range slots {
		t.Errorf("no embedded file mapped to %s", key)
	}
	files, err := fs.Glob(assets, "viewer/*/*")
	if err != nil {
		t.Fatal(err)
	}
	for _, path := range files {
		if !used[path] {
			t.Errorf("unused viewer file %s", path)
		}
	}
}
