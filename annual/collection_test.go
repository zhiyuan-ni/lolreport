package annual

import (
	"encoding/json"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"testing"
)

func TestPatchCollection(t *testing.T) {
	t.Run("ARAM-21 embed only the Mayhem reference list and historical picks", func(t *testing.T) {
		dir := t.TempDir()
		for name, body := range map[string]string{
			"summary.json": `{"Region":"EUW1"}`,
			"players.csv":  strings.ReplaceAll(sampleCSV, ",1238,", ",1,"),
		} {
			if err := os.WriteFile(filepath.Join(dir, name), []byte(body), 0600); err != nil {
				t.Fatal(err)
			}
		}
		path, err := Write(dir, 0)
		if err != nil {
			t.Fatal(err)
		}
		raw, err := os.ReadFile(path)
		if err != nil {
			t.Fatal(err)
		}
		_, tail, ok := strings.Cut(string(raw), `<script id="data" type="application/json">`)
		if !ok {
			t.Fatal("missing data")
		}
		input, _, _ := strings.Cut(tail, "</script>")
		var d recap
		if err := json.Unmarshal([]byte(input), &d); err != nil {
			t.Fatal(err)
		}
		c := d.Collection
		if len(d.Lab.Tags) != 2 || len(d.Lab.Tags[1048]) == 0 || len(d.Lab.Tags[1238]) > 0 || len(d.Lab.CoreItems) != 0 {
			t.Fatal("ARAM-33 include only recorded tags and eligible personal items")
		}
		if len(c.Champions) != 173 || len(c.Augments) != 244 {
			t.Fatal("patch list size changed")
		}
		for key, ids := range map[string][]int{"c": c.Champions, "a": c.Augments} {
			seen := map[int]bool{}
			for _, id := range ids {
				entry := d.Catalog[key+strconv.Itoa(id)]
				if id <= 0 || seen[id] || len(entry) < 3 || entry[2] == "" {
					t.Fatalf("invalid reference entry %s%d", key, id)
				}
				seen[id] = true
				if key == "c" && d.Roles[id] == "" {
					t.Fatalf("missing role for %d", id)
				}
				if key == "a" {
					switch c.Tiers[id] {
					case "silver", "gold", "prismatic":
					default:
						t.Fatalf("unexpected tier for %d", id)
					}
				}
			}
			if key == "a" && (seen[1] || !seen[1238]) {
				t.Fatal("historical picks changed the patch list")
			}
		}
		if len(c.Tiers) != 245 || c.Tiers[1] != "prismatic" || d.Catalog["a1"] == nil || d.Catalog["a2"] != nil {
			t.Fatal("incorrect historical tier or unexpected non-Mayhem content")
		}
		for _, token := range []string{"__FEATURES__", "__COLLECTIONS__", "__HONOURS__"} {
			if strings.Contains(string(raw), token) {
				t.Fatalf("unresolved asset %s", token)
			}
		}
	})
}

func TestLabReference(t *testing.T) {
	t.Run("ARAM-34 patch item reference and augment tags", func(t *testing.T) {
		raw, err := assets.ReadFile("assets/lab.json")
		var ref labReference
		if err != nil || json.Unmarshal(raw, &ref) != nil {
			t.Fatal("missing lab metadata")
		}
		items := map[int]bool{}
		for _, id := range ref.CoreItems {
			if id <= 0 || items[id] {
				t.Fatal("invalid reference item")
			}
			items[id] = true
		}
		if !items[3089] || !items[3097] || items[1001] || items[3111] || items[1058] || items[2138] {
			t.Fatal("unexpected item eligibility")
		}
		if strings.Join(ref.Tags[1041], ",") != "resilience,damage" || len(ref.Tags[1238]) == 0 {
			t.Fatal("missing display tags")
		}
	})
}
