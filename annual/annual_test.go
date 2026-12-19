package annual

import (
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

const sampleCSV = `gameId,startUTC,role,champion,item0,item1,item2,item3,item4,item5,item6,playerAugment1,playerAugment2,playerAugment3,playerAugment4,playerAugment5,playerAugment6
918271831,2025-12-31T23:10:00Z,self,126,3111,0,,,,,999991,1238,0,0,0,0,1048
918271831,2025-12-31T23:10:00Z,self,126,3111,0,,,,,999991,1238,0,0,0,0,1048
918271831,2025-12-31T23:10:00Z,enemy,999992,999993,0,,,,,999991,1238,0,0,0,0,1048
918271832,2025-03-10T18:00:00Z,self,111,3111,,,,,,0,0,0,0,0,0,0
918271833,2026-07-14T22:30:00Z,self,111,3111,,,,,,0,0,0,0,0,0,0
`

func TestRecap(t *testing.T) {
	t.Run("ARAM-14 Berlin year boundaries, summer time, ownership and slot rules", func(t *testing.T) {
		for _, year := range []int{0, 2026} {
			g, err := readGames(strings.NewReader(sampleCSV), year)
			if err != nil || len(g) != 2 || g[0].Date != "2026-07-15" || g[0].Hour != 0 || g[1].Date != "2026-01-01" || len(g[1].Items) != 1 || len(g[1].Augments) != 2 || g[1].Augments[1] != 1048 {
				t.Fatal(g, err)
			}
		}
		if g, e := readGames(strings.NewReader(sampleCSV), 2025); e != nil || len(g) != 1 {
			t.Fatal(g, e)
		}
		if _, e := readGames(strings.NewReader(sampleCSV), 2024); e == nil {
			t.Fatal("empty year accepted")
		}
		if _, e := readGames(strings.NewReader("role,gameId\nself,8"), 0); e == nil {
			t.Fatal("incomplete export accepted")
		}
	})
	t.Run("ARAM-15 offline bilingual HTML excludes identifiers, unrelated fields and other players", func(t *testing.T) {
		dir := t.TempDir()
		for name, s := range map[string]string{"summary.json": `{"Region":"EUW1","SGP":{"UniqueIDs":1000},"Failed":1,"Pending":2,"unknown":"private-test-string"}`, "players.csv": sampleCSV} {
			if err := os.WriteFile(filepath.Join(dir, name), []byte(s), 0600); err != nil {
				t.Fatal(err)
			}
		}
		path, err := Write(dir, 0)
		if err != nil || filepath.Base(path) != "LOLReport-2026.html" {
			t.Fatal(path, err)
		}
		b, err := os.ReadFile(path)
		if err != nil {
			t.Fatal(err)
		}
		html := string(b)
		t.Run("ARAM-102 keep scan diagnostics out of the report", func(t *testing.T) {
			for _, key := range []string{"Failed", "Pending", "RecentOnly"} {
				if strings.Contains(html, `"`+key+`":`) {
					t.Errorf("unexpected scan field %s", key)
				}
			}
		})
		t.Run("ARAM-64 anonymous downloads start with a clean standalone document", func(t *testing.T) {
			_, tail, ok := strings.Cut(html, `<script id="share-frame" type="application/json">`)
			body, _, closed := strings.Cut(tail, "</script>")
			var frame []string
			if !ok || !closed || json.Unmarshal([]byte(body), &frame) != nil || len(frame) != 2 {
				t.Fatal("invalid standalone shell")
			}
			if !strings.HasSuffix(frame[0], `<script id="data" type="application/json">`) ||
				!strings.HasPrefix(frame[1], "</script>") {
				t.Fatal("invalid data insertion point")
			}
			doc := strings.Join(frame, "{}")
			t.Run("ARAM-109 both offline shells include the story selector", func(t *testing.T) {
				for _, page := range []string{html, doc} {
					for _, want := range []string{"function selectHighlights(", "function switchStoryEdition(", `data-edition="full"`, `data-edition="highlights"`, ".edition-picker"} {
						if !strings.Contains(page, want) {
							t.Fatal("incomplete story selector", want)
						}
					}
					if strings.Contains(page, "__CURATION") {
						t.Fatal("unresolved story selector template")
					}
				}
			})
			t.Run("ARAM-83 both offline documents contain the optional 3D viewer", func(t *testing.T) {
				for _, page := range []string{html, doc} {
					for _, want := range []string{`id="showcase"`, "function openShowcase(", "function makeClockOwl(", "function createStage(", "function loadSceneEngine(", "function checkModel(", "three.js authors", "connect-src 'none'", "webglcontextlost"} {
						if !strings.Contains(page, want) {
							t.Fatal("incomplete offline viewer", want)
						}
					}
					for _, token := range []string{"__SHOWCASE", "__ENGINE", "__STAGE__", "__OWL__", "__FOUNDRY__"} {
						if strings.Contains(page, token) {
							t.Fatal("unresolved viewer template", token)
						}
					}
				}
			})
			t.Run("ARAM-86 both shells support the animated cover and its static fallback", func(t *testing.T) {
				for _, page := range []string{html, doc} {
					for _, want := range []string{"function boilerStage(", "function mountCoverStage(", "data-stage-cover", "data-restore-cover", "unmountCoverStage()"} {
						if !strings.Contains(page, want) {
							t.Fatal("incomplete 3D cover", want)
						}
					}
				}
			})
			t.Run("ARAM-81 both shells contain the cover picker and 3D crest", func(t *testing.T) {
				for _, page := range []string{html, doc} {
					for _, want := range []string{"function coverSubjects(", "data-subject=", ".year-portraits", "function mountCrest(", "function crestMesh("} {
						if !strings.Contains(page, want) {
							t.Fatal("incomplete overview", want)
						}
					}
					if strings.Contains(page, "__CREST__") {
						t.Fatal("unresolved crest template")
					}
				}
			})
			t.Run("ARAM-76 story panels and plots are self-contained in both reports", func(t *testing.T) {
				for _, page := range []string{html, doc} {
					for _, want := range []string{".rank-meter::after", ".mode-ring", ".hour-curve", "function scrubTime(", "function modeDistribution("} {
						if !strings.Contains(page, want) {
							t.Fatal("incomplete story visualization", want)
						}
					}
					if strings.Contains(page, "__VISUALS_STYLE__") {
						t.Fatal("unresolved story panel styles")
					}
				}
			})
			t.Run("ARAM-73 both shells contain the story scenes", func(t *testing.T) {
				for _, page := range []string{html, doc} {
					for _, want := range []string{"function sceneBackdrop(", "const storyScenes", "section-links", "scene-prism", "edge-compass", "@keyframes spotlight"} {
						if !strings.Contains(page, want) {
							t.Fatal("incomplete story scene", want)
						}
					}
					if strings.Contains(page, "__SCENE") {
						t.Fatal("unresolved scene template")
					}
				}
			})
			t.Run("ARAM-70 the private and anonymous shells include the opening", func(t *testing.T) {
				for _, page := range []string{html, doc} {
					for _, want := range []string{`id="horizon-template"`, `id="prologue"`, "function openPrologue(", "data-pause-intro", "@keyframes intro-progress", "data-exit-intro", "data-prologue"} {
						if !strings.Contains(page, want) {
							t.Fatal("incomplete opening", want)
						}
					}
					if strings.Contains(page, "__PROLOGUE") || strings.Contains(page, "__HORIZON__") {
						t.Fatal("unresolved opening template")
					}
				}
			})
			t.Run("ARAM-212 both reports embed the linked performance dashboard", func(t *testing.T) {
				for _, page := range []string{html, doc} {
					for _, want := range []string{"function boardSelection(", "function boardBuckets(", "function renderDashboard(", "data-board-field", "data-board-bin", "data-board-pick", ".board-plot"} {
						if !strings.Contains(page, want) {
							t.Fatal("missing dashboard feature", want)
						}
					}
					if strings.Contains(page, "__DASHBOARD") {
						t.Fatal("unresolved dashboard template")
					}
				}
			})
			t.Run("ARAM-206 both documents embed the chapter player and music controls", func(t *testing.T) {
				for _, page := range []string{html, doc} {
					for _, want := range []string{"function chapterMusic(", "function movementPlayer(", "function followSoundtrack(", "function scoreChange(", "data-score-choice", "data-score-auto", "data-score-play", ".score-disc"} {
						if !strings.Contains(page, want) {
							t.Fatal("missing chapter score feature", want)
						}
					}
					if strings.Contains(page, "__MOVEMENTS__") || strings.Contains(page, "__SOUNDTRACK__") {
						t.Fatal("unresolved chapter score template")
					}
				}
			})
			t.Run("ARAM-67 both documents include the offline soundtrack and its controls", func(t *testing.T) {
				for _, page := range []string{html, doc} {
					for _, want := range []string{"function renderScore(", "new OfflineAudioContext(", "data-audio-open", "data-audio-level", ".audio-panel", "function soundCue("} {
						if !strings.Contains(page, want) {
							t.Fatal("missing audio feature", want)
						}
					}
					if strings.Contains(page, "__AUDIO") || strings.Contains(page, "__SCORE__") {
						t.Fatal("unresolved audio template")
					}
				}
			})
			for _, key := range []string{"__SHARE", "EUW1", "2026-07-15", `id="share-frame"`, `"Contacts":`} {
				if strings.Contains(doc, key) {
					t.Fatal("unexpected data in standalone shell", key)
				}
			}
			for _, key := range []string{"<!doctype html>", "connect-src 'none'", "data:font/woff2", "function openCeremony(", "function openPosters(", "render();", "</html>"} {
				if !strings.Contains(doc, key) {
					t.Fatal("incomplete standalone shell", key)
				}
			}
		})
		t.Run("ARAM-61 embed the poster gallery and PNG encoder offline", func(t *testing.T) {
			for _, want := range []string{"function openPosters(", "function paintPoster(", "function savePoster(", "poster-studio", "data-template", "2160 × 3200", "image/png"} {
				if !strings.Contains(html, want) {
					t.Fatal("missing poster element", want)
				}
			}
			if strings.Contains(html, "__POSTERS") {
				t.Fatal("unresolved poster template")
			}
		})
		t.Run("ARAM-57 embed the awards ceremony and its trophy offline", func(t *testing.T) {
			for _, want := range []string{"function ceremonyAwards(", "function openCeremony(", "data-ceremony", "cup-symbol", "@keyframes cup-lift"} {
				if !strings.Contains(html, want) {
					t.Fatal("missing ceremony element", want)
				}
			}
			for _, key := range []string{"__CEREMONY", "__AWARDS", "__CUP__"} {
				if strings.Contains(html, key) {
					t.Fatal("unresolved ceremony template", key)
				}
			}
		})
		t.Run("ARAM-144 embed the award stage and nomination controls offline", func(t *testing.T) {
			for _, want := range []string{"marquee-frame", "marquee-brass", "nominee-lineup", "data-award-play", "data-joint", "data-candidate"} {
				if !strings.Contains(html, want) {
					t.Fatal("missing ceremony element", want)
				}
			}
			if strings.Contains(html, "__MARQUEE__") {
				t.Fatal("unresolved ceremony artwork")
			}
		})
		t.Run("ARAM-152 embed champion memoirs and cards offline", func(t *testing.T) {
			for _, want := range []string{`id="memoir"`, `id="memoir-extra"`, "function memoirFacts(", "function memoirPlay(", "function mountMemoirCard(", "function showMemoir(", ".memoir-scene", ".collector-studio", ".memoir-breakdown"} {
				if !strings.Contains(html, want) {
					t.Fatal("missing memoir element", want)
				}
			}
			if strings.Contains(html, "__MEMOIR") {
				t.Fatal("unresolved memoir template")
			}
		})
		t.Run("ARAM-158 embed annual timeline and offline navigation", func(t *testing.T) {
			for _, want := range []string{`id="chronicle"`, "function chronicleFacts(", "function openChronicle(", ".chronicle-dial", ".chronicle-calendar", "data-chronicle-play", "data-chronicle-evidence"} {
				if !strings.Contains(html, want) {
					t.Fatal("missing timeline element", want)
				}
			}
			if strings.Contains(html, "__CHRONICLE") {
				t.Fatal("unresolved annual timeline template")
			}
		})
		t.Run("ARAM-164 embed match memories, browsing and evidence in both templates", func(t *testing.T) {
			for _, want := range []string{`id="gallery"`, "function galleryFacts(", "function openGallery(", ".gallery-grid", ".gallery-stage", "data-gallery-scene", "data-gallery-match", "data-gallery-record"} {
				if !strings.Contains(html, want) {
					t.Fatal("missing gallery element", want)
				}
			}
			if strings.Contains(html, "__GALLERY") {
				t.Fatal("unresolved gallery template")
			}
		})
		t.Run("ARAM-182 embed the private and anonymous honors collection", func(t *testing.T) {
			for _, want := range []string{`id="vault"`, `id="vault-extra"`, "function vaultCollection(", "function vaultArtwork(", "function openVault(", "function drawVaultPrint(", "data-vault-replay", "data-vault-evidence", "data-vault-swap", ".vault-grid"} {
				if !strings.Contains(html, want) || strings.Contains(html, "__VAULT") {
					t.Fatal("invalid vault template", want)
				}
			}
		})
		t.Run("ARAM-170 embed performance analysis with metrics and linked evidence", func(t *testing.T) {
			for _, want := range []string{`id="analysis"`, "function analysisSeries(", "function analysisChampionTable(", "function openAnalysis(", ".analysis-chart", "data-analysis-range", "data-analysis-period", "data-analysis-show", "data-analysis-side"} {
				if !strings.Contains(html, want) {
					t.Fatal("missing analysis element", want)
				}
			}
			if strings.Contains(html, "__ANALYSIS") {
				t.Fatal("unresolved analysis template")
			}
		})
		t.Run("ARAM-53 embed personalized chapters offline", func(t *testing.T) {
			for _, want := range []string{"function addLetter(", "function recoveryRun(", "function farewell(", ".year-letter", ".run-chart", "data-memory"} {
				if !strings.Contains(html, want) {
					t.Fatal("missing narrative element", want)
				}
			}
			if strings.Contains(html, "__NARRATIVE") {
				t.Fatal("unresolved narrative template")
			}
		})
		t.Run("ARAM-50 embed motion styles and controls offline", func(t *testing.T) {
			for _, want := range []string{"function motionControl(", "data-motion-toggle", "@keyframes camera-drift", "@keyframes number-roll", "attr(data-frames)", "@keyframes medal-in"} {
				if !strings.Contains(html, want) {
					t.Fatal("missing motion element", want)
				}
			}
			if strings.Contains(html, "__MOTION") {
				t.Fatal("unresolved motion template")
			}
		})
		t.Run("ARAM-47 embed the data explorer and match history", func(t *testing.T) {
			for _, want := range []string{"function rankedPicks(", "function activityCalendar(", "function renderHistory(", ".calendar-grid"} {
				if !strings.Contains(html, want) {
					t.Fatal("missing data explorer element", want)
				}
			}
			if strings.Contains(html, "__EXPLORER") || strings.Contains(html, "__HISTORY") {
				t.Fatal("unresolved explorer template")
			}
		})
		t.Run("ARAM-45 embed chapter layouts and interactions", func(t *testing.T) {
			for _, want := range []string{"function storySpread(", "function inspectTime(", ".layout-timeline", ".album-preview"} {
				if !strings.Contains(html, want) {
					t.Fatal("missing story layout element", want)
				}
			}
			if strings.Contains(html, "__LAYOUTS") {
				t.Fatal("unresolved story layout template")
			}
		})
		t.Run("ARAM-43 mode themes are part of the offline template", func(t *testing.T) {
			for _, want := range []string{"const modeThemes =", "applyModeTheme();", ".spotlight-list", "--chapter-paper"} {
				if !strings.Contains(html, want) {
					t.Fatal("missing theme element", want)
				}
			}
			if strings.Contains(html, "__THEMES") {
				t.Fatal("unresolved theme template")
			}
		})
		t.Run("ARAM-200 embed the stage, light presets and accessible preview", func(t *testing.T) {
			for _, want := range []string{"function stageSet(", "function stageLightFor(", "function pairBlocking(", "function frameAboveCard(", "function connectTurntable(", "data-lighting-choice", ".stage-turn", "--headroom"} {
				if !strings.Contains(html, want) || strings.Contains(html, "__STAGE_DESIGN__") {
					t.Fatal("invalid 3D stage template", want)
				}
			}
		})
		t.Run("ARAM-194 embed the year story order and index", func(t *testing.T) {
			for _, want := range []string{"function storyOrder(", "function storyPage(", "function storySectionPages(", ".story-page-list", "data-story-section", "data-extended", "data-bookend"} {
				if !strings.Contains(html, want) || strings.Contains(html, "__STORY_") {
					t.Fatal("invalid year story template", want)
				}
			}
		})
		t.Run("ARAM-188 embed the personalized lobby and its four sections", func(t *testing.T) {
			for _, want := range []string{"function lobbyFacts(", "function lobbyDirectory(", "function mountLobbyHorizon(", ".lobby-directory", "data-lobby-pick", "data-lobby-evidence", "data-wing="} {
				if !strings.Contains(html, want) || strings.Contains(html, "__LOBBY") {
					t.Fatal("invalid lobby template", want)
				}
			}
		})
		t.Run("ARAM-41 embed the overview and both navigation levels", func(t *testing.T) {
			for _, want := range []string{"function annualOverview()", ".year-cover", `id="data-nav"`, `data-page="overview"`} {
				if !strings.Contains(html, want) {
					t.Fatal("missing overview element", want)
				}
			}
			if strings.Contains(html, "__OVERVIEW") {
				t.Fatal("unresolved overview template")
			}
		})
		for _, bad := range []string{"private-test-string", "918271831", "999992", "999993", "999991", "__DATA__", "__COVER__", "__FONT__", "__JS__", "__STYLE__", "__PORO__", "__OFL__", "__DUO__", "__TROPHIES__", "__CELEBRATION__", "__LAB__", "__LAB_STYLE__"} {
			if strings.Contains(html, bad) {
				t.Fatal("unexpected data in export", bad)
			}
		}
		for _, want := range []string{"connect-src 'none'", `data-lang="zh"`, `data-lang="en"`, "data:font/woff2", "data:image/webp", `"c126":["Jayce"`, `"a1048":`, `"i3111":`, "function saveDuoPoster(", "function earnMedals(", "function moments("} {
			if !strings.Contains(html, want) {
				t.Fatal("missing content", want)
			}
		}
	})
}
func TestStory(t *testing.T) {
	t.Run("ARAM-18 build classification, personal scope and chronological order", func(t *testing.T) {
		if magicBuild([]int{3118, 3118, 3006}) || !magicBuild([]int{3118, 4005}) {
			t.Fatal("AP threshold")
		}
		src := strings.Split(sampleCSV, "\n")[0] + ",won,kills\n"
		row := func(game, clock, role, champ, items, stats string) string {
			return strings.Join([]string{game, clock, role, champ, items, "0,0,0,0,0,0,0,0,0,0,0", stats}, ",") + "\n"
		}
		src += row("10", "2026-03-13T04:36:00Z", "enemy", "22", "3118,4005", "1,50")
		src += row("10", "2026-03-13T04:36:00Z", "self", "126", "0,0", "0,0")
		src += row("10", "2026-03-13T04:36:00Z", "ally", "35", "3118,3118", ",")
		src += row("10", "2026-03-13T04:36:00Z", "enemy", "22", "3118,4005", "1,50")
		src += row("20", "2026-03-13T04:56:00Z", "self", "22", "3118,4005", ",")
		src += row("21", "2026-03-13T05:56:00Z", "ally", "22", "3118,4005", "1,50")
		src += row("22", "2025-03-13T05:56:00Z", "self", "22", "3118,4005", "1,50")
		games, err := readGames(strings.NewReader(src), 0)
		if err != nil || len(games) != 2 || games[0].Minute != 56 || games[1].Minute != 36 {
			t.Fatal(err, len(games))
		}
		if len(games[0].Stats) != 0 || len(games[1].Stats) != 2 || games[1].Stats["won"] != 0 {
			t.Fatal("missing and zero conflated")
		}
		if games[1].encounters[22].EnemyAP != 1 || games[1].encounters[35].AllyAP != 0 || games[0].encounters[22].SelfAP != 1 {
			t.Fatal("misattributed builds")
		}
		root := t.TempDir()
		if err := os.WriteFile(filepath.Join(root, "summary.json"), []byte(`{"Region":"EUW1"}`), 0600); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(filepath.Join(root, "players.csv"), []byte(src), 0600); err != nil {
			t.Fatal(err)
		}
		path, err := Build(root, 0, true)
		if err != nil || filepath.Base(path) != "LOLReport-2026-offline.html" {
			t.Fatal(path, err)
		}
		b, err := os.ReadFile(path)
		if err != nil {
			t.Fatal(err)
		}
		html := string(b)
		for _, want := range []string{`"Offline":true`, `"Ally":0,"Enemy":1,"Self":1,"AllyAP":0,"EnemyAP":1,"SelfAP":1`, `id="story"`, "savePoster", "data-jump", "image/png"} {
			if !strings.Contains(html, want) {
				t.Fatal("missing story element", want)
			}
		}
		for _, bad := range []string{`"kills":50`, "__STORY__", "__STORY_STYLE__"} {
			if strings.Contains(html, bad) {
				t.Fatal("unexpected content", bad)
			}
		}
	})
}
