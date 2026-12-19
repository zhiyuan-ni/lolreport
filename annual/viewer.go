package annual

import (
	"embed"
	"encoding/base64"
	"strings"
)

//go:embed assets/*.json assets/images/*.webp assets/outfit.woff2 assets/OFL.txt assets/Blitzcrank.glb
//go:embed viewer/page.html viewer/*/*.js viewer/*/*.css viewer/*/*.svg
//go:embed vendor/renderer.min.js vendor/THREE-LICENSE.txt
var assets embed.FS

// The template controls script and style order. Only these files are inlined.
// Match data and the anonymous export frame are inserted separately.
var viewerFiles = map[string]string{
	"__OFL__": "assets/OFL.txt",

	"__COVER__": "assets/images/cover.webp",
	"__PORO__":  "assets/images/poro.webp",

	"__FONT__": "assets/outfit.woff2",

	"__ENGINE_LICENSE__": "vendor/THREE-LICENSE.txt",
	"__ENGINE__":         "vendor/renderer.min.js",

	"__AUDIO_STYLE__": "viewer/audio/audio.css",
	"__AUDIO__":       "viewer/audio/audio.js",
	"__MOVEMENTS__":   "viewer/audio/movements.js",
	"__SCORE__":       "viewer/audio/score.js",
	"__SOUNDTRACK__":  "viewer/audio/soundtrack.js",

	"__AWARDS__":         "viewer/awards/awards.js",
	"__CELEBRATION__":    "viewer/awards/celebration.css",
	"__CEREMONY_STYLE__": "viewer/awards/ceremony.css",
	"__CEREMONY__":       "viewer/awards/ceremony.js",
	"__CUP__":            "viewer/awards/cup.svg",
	"__HONOURS__":        "viewer/awards/honours.js",
	"__MARQUEE__":        "viewer/awards/marquee.svg",
	"__TROPHIES__":       "viewer/awards/trophies.js",

	"__COMPARE_FACTS__": "viewer/compare/compare-facts.js",
	"__COMPARE_VIEWS__": "viewer/compare/compare-views.js",
	"__COMPARE_STYLE__": "viewer/compare/compare.css",
	"__COMPARE__":       "viewer/compare/compare.js",

	"__JS__":            "viewer/core/app.js",
	"__FEATURES__":      "viewer/core/features.css",
	"__LAYOUTS_STYLE__": "viewer/core/layouts.css",
	"__LAYOUTS__":       "viewer/core/layouts.js",
	"__MODES__":         "viewer/core/modes.js",
	"__MOTION_STYLE__":  "viewer/core/motion.css",
	"__MOTION__":        "viewer/core/motion.js",
	"__STYLE__":         "viewer/core/style.css",
	"__THEMES_STYLE__":  "viewer/core/themes.css",
	"__THEMES__":        "viewer/core/themes.js",

	"__CHRONICLE_FACTS__":   "viewer/memories/chronicle-facts.js",
	"__CHRONICLE_STYLE__":   "viewer/memories/chronicle.css",
	"__CHRONICLE__":         "viewer/memories/chronicle.js",
	"__GALLERY_FACTS__":     "viewer/memories/gallery-facts.js",
	"__GALLERY_STYLE__":     "viewer/memories/gallery.css",
	"__GALLERY__":           "viewer/memories/gallery.js",
	"__MEMOIR_CARD_STYLE__": "viewer/memories/memoir-card.css",
	"__MEMOIR_CARD__":       "viewer/memories/memoir-card.js",
	"__MEMOIR_FACTS__":      "viewer/memories/memoir-facts.js",
	"__MEMOIR_PLAY_STYLE__": "viewer/memories/memoir-play.css",
	"__MEMOIR_PLAY__":       "viewer/memories/memoir-play.js",
	"__MEMOIR_STYLE__":      "viewer/memories/memoir.css",
	"__MEMOIR__":            "viewer/memories/memoir.js",

	"__CREST__":          "viewer/overview/crest.js",
	"__LOBBY_FACTS__":    "viewer/overview/lobby-facts.js",
	"__LOBBY_STYLE__":    "viewer/overview/lobby.css",
	"__LOBBY__":          "viewer/overview/lobby.js",
	"__OVERVIEW_STYLE__": "viewer/overview/overview.css",
	"__OVERVIEW__":       "viewer/overview/overview.js",
	"__RECENT__":         "viewer/recent/recent.js",
	"__RECENT_STYLE__":   "viewer/recent/recent.css",

	"__CINEMA_STYLE__":      "viewer/scenes/cinema.css",
	"__CINEMA__":            "viewer/scenes/cinema.js",
	"__ENVIRONMENT_STYLE__": "viewer/scenes/environments.css",
	"__ENVIRONMENTS__":      "viewer/scenes/environments.js",
	"__HORIZON__":           "viewer/scenes/horizon.svg",
	"__PROLOGUE_STYLE__":    "viewer/scenes/prologue.css",
	"__PROLOGUE__":          "viewer/scenes/prologue.js",
	"__SCENE_STYLE__":       "viewer/scenes/scenes.css",
	"__SCENES__":            "viewer/scenes/scenes.js",
	"__SCENE_ART__":         "viewer/scenes/scenes.svg",
	"__VISUALS_STYLE__":     "viewer/scenes/visuals.css",

	"__PROJECT_LINKS__": "viewer/sharing/project.js",
	"__POSTERS_STYLE__": "viewer/sharing/posters.css",
	"__POSTERS__":       "viewer/sharing/posters.js",
	"__SHARE_STYLE__":   "viewer/sharing/share.css",
	"__SHARE__":         "viewer/sharing/share.js",

	"__DUO_MEMORIES_STYLE__": "viewer/social/duo-memories.css",
	"__DUO__":                "viewer/social/duo.js",
	"__MEMORIES_STYLE__":     "viewer/social/memories.css",
	"__MEMORIES__":           "viewer/social/memories.js",
	"__SOCIAL_STYLE__":       "viewer/social/social.css",
	"__SOCIAL__":             "viewer/social/social.js",

	"__BACKGROUND_STYLE__": "viewer/stage/backgrounds.css",
	"__BACKGROUNDS__":      "viewer/stage/backgrounds.js",
	"__FOUNDRY__":          "viewer/stage/foundry.js",
	"__OWL__":              "viewer/stage/owl.js",
	"__PARTICLES__":        "viewer/stage/particles.js",
	"__SHOWCASE_STYLE__":   "viewer/stage/showcase.css",
	"__SHOWCASE__":         "viewer/stage/showcase.js",
	"__STAGE_DESIGN__":     "viewer/stage/stage-design.js",
	"__STAGE__":            "viewer/stage/stage.js",
	"__STUDIO__":           "viewer/stage/studio.js",

	"__ANALYSIS_CHARTS__": "viewer/stats/analysis-charts.js",
	"__ANALYSIS_FACTS__":  "viewer/stats/analysis-facts.js",
	"__ANALYSIS_STYLE__":  "viewer/stats/analysis.css",
	"__ANALYSIS__":        "viewer/stats/analysis.js",
	"__COLLECTIONS__":     "viewer/stats/collections.js",
	"__DASHBOARD_FACTS__": "viewer/stats/dashboard-facts.js",
	"__DASHBOARD_STYLE__": "viewer/stats/dashboard.css",
	"__DASHBOARD__":       "viewer/stats/dashboard.js",
	"__EXPLORER_STYLE__":  "viewer/stats/explorer.css",
	"__EXPLORER__":        "viewer/stats/explorer.js",
	"__HISTORY__":         "viewer/stats/history.js",
	"__LAB_STYLE__":       "viewer/stats/lab.css",
	"__LAB__":             "viewer/stats/lab.js",

	"__CHAPTERS__":          "viewer/story/chapters.js",
	"__CURATION_STYLE__":    "viewer/story/curation.css",
	"__CURATION__":          "viewer/story/curation.js",
	"__INSIGNIA_STYLE__":    "viewer/story/insignia.css",
	"__INSIGNIA__":          "viewer/story/insignia.js",
	"__MODE_STORY_STYLE__":  "viewer/story/mode-stories.css",
	"__MODE_STORIES__":      "viewer/story/mode-stories.js",
	"__NARRATIVE_STYLE__":   "viewer/story/narrative.css",
	"__NARRATIVE__":         "viewer/story/narrative.js",
	"__PERSONALITY_STYLE__": "viewer/story/personality.css",
	"__PERSONALITY__":       "viewer/story/personality.js",
	"__STORY_ARC__":         "viewer/story/story-arc.js",
	"__STORY_INDEX_STYLE__": "viewer/story/story-index.css",
	"__STORY_INDEX__":       "viewer/story/story-index.js",
	"__STORY_STYLE__":       "viewer/story/story.css",
	"__STORY__":             "viewer/story/story.js",

	"__VAULT_ART__":   "viewer/vault/vault-art.js",
	"__VAULT_FACTS__": "viewer/vault/vault-facts.js",
	"__VAULT_PRINT__": "viewer/vault/vault-print.js",
	"__VAULT_VIEWS__": "viewer/vault/vault-views.js",
	"__VAULT_STYLE__": "viewer/vault/vault.css",
	"__VAULT__":       "viewer/vault/vault.js",
}

func viewerTemplate() (string, error) {
	tmpl, err := assets.ReadFile("viewer/page.html")
	if err != nil {
		return "", err
	}
	parts := make([]string, 0, 2*len(viewerFiles))
	for key, file := range viewerFiles {
		raw, err := assets.ReadFile(file)
		if err != nil {
			return "", err
		}
		value := string(raw)
		if strings.HasSuffix(file, ".webp") || strings.HasSuffix(file, ".woff2") {
			value = base64.StdEncoding.EncodeToString(raw)
		}
		parts = append(parts, key, value)
	}
	return strings.NewReplacer(parts...).Replace(string(tmpl)), nil
}
