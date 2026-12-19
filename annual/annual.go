// Package annual turns one local probe export into a self-contained recap.
package annual

import (
	"embed"
	"encoding/base64"
	"encoding/csv"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"sort"
	"strconv"
	"strings"
	"time"
	_ "time/tzdata"
)

//go:embed assets/* page.html style.css modes.js app.js story.js story.css chapters.js collections.js honours.js features.css social.js social.css trophies.js duo.js celebration.css lab.js lab.css
//go:embed overview.js overview.css themes.js themes.css layouts.js layouts.css crest.js
//go:embed lobby-facts.js lobby.js lobby.css
//go:embed story-arc.js story-index.js story-index.css
//go:embed explorer.js history.js explorer.css dashboard-facts.js dashboard.js dashboard.css
//go:embed motion.js motion.css
//go:embed narrative.js narrative.css curation.js curation.css
//go:embed awards.js ceremony.js ceremony.css cup.svg marquee.svg
//go:embed posters.js posters.css
//go:embed share.js share.css
//go:embed score.js movements.js soundtrack.js audio.js audio.css
//go:embed prologue.js prologue.css horizon.svg
//go:embed scenes.js scenes.css scenes.svg visuals.css cinema.js cinema.css
//go:embed showcase.js showcase.css stage.js studio.js stage-design.js foundry.js owl.js vendor/renderer.min.js vendor/THREE-LICENSE.txt
//go:embed backgrounds.js backgrounds.css particles.js
//go:embed environments.js environments.css mode-stories.js mode-stories.css
//go:embed memories.js memories.css duo-memories.css
//go:embed memoir.js memoir.css memoir-facts.js memoir-play.js memoir-play.css memoir-card.js memoir-card.css
//go:embed gallery.js gallery-facts.js gallery.css
//go:embed analysis.js analysis-facts.js analysis-charts.js analysis.css
//go:embed vault.js vault-facts.js vault-art.js vault-views.js vault-print.js vault.css
//go:embed compare.js compare-facts.js compare-views.js compare.css
//go:embed chronicle.js chronicle-facts.js chronicle.css
//go:embed personality.js personality.css insignia.js insignia.css
var assets embed.FS

type encounter struct{ Ally, Enemy, Self, AllyAP, EnemyAP, SelfAP int }

type match struct {
	gameID     int64
	Roster     *Roster `json:"r,omitempty"`
	Guests     []int   `json:"guests,omitempty"`
	start      time.Time
	encounters map[int]encounter
	Queue      int            `json:"q"`
	Minute     int            `json:"minute"`
	Stats      map[string]int `json:"s,omitempty"`
	Date       string         `json:"date"`
	Hour       int            `json:"hour"`
	Champion   int            `json:"c"`
	Items      []int          `json:"i"`
	Augments   []int          `json:"a"`
}

// YearCount describes a sibling private report generated in the same folder.
type YearCount struct {
	Year, Matches int
}

type recap struct {
	Language       string          `json:",omitempty"`
	Edition        string          `json:",omitempty"`
	Simulated      bool            `json:",omitempty"`
	Comparison     *comparisonBook `json:",omitempty"`
	ComparisonRefs map[int]int     `json:",omitempty"`
	Years          []YearCount     `json:",omitempty"`
	Contacts       []Contact       `json:",omitempty"`
	Collection     collection
	Lab            labReference
	Rankings       standings
	Roles          map[int]string
	Offline        bool
	Art            map[string]string
	ChampionArt    map[int]string
	ChampionModels map[int]string `json:",omitempty"`
	IdleLibrary    *idleLibrary   `json:",omitempty"`
	Builds         map[int]encounter
	Modes          []modeView
	Queues         map[int]Queue
	Region         string
	Year           int
	Games          []match
	Catalog        map[string][]string
}

// Keep the reference lists independent from the picks in a historical export.
type collection struct {
	Champions, Augments []int
	Tiers               map[int]string
}

// Patch display tags and a reference set of high-cost items for the final inventory.
type labReference struct {
	Tags      map[int][]string
	CoreItems []int
}

// Use a conservative, explicit list of completed magic items. Count distinct
// items only. An unclassified build is never assumed to be physical damage.
func magicBuild(items []int) bool {
	seen := map[int]bool{}
	for _, id := range items {
		switch id {
		case 2503, 2510, 2522, 3003, 3040, 3089, 3100, 3102, 3115, 3116, 3118, 3128, 3135, 3137,
			3152, 3157, 3165, 3430, 4005, 4010, 4013, 4015, 4628, 4629, 4633, 4636, 4637, 4644, 4645,
			4646, 6653, 6655, 6656, 6657, 8010:
			seen[id] = true
		}
	}
	return len(seen) >= 2
}
func (e *encounter) add(role string, magic bool) {
	switch role {
	case "ally":
		e.Ally++
		if magic {
			e.AllyAP++
		}
	case "enemy":
		e.Enemy++
		if magic {
			e.EnemyAP++
		}
	case "self":
		e.Self++
		if magic {
			e.SelfAP++
		}
	}
}

func readGames(src io.Reader, year int) ([]match, error) {
	games, err := readPlayerRows(src, year)
	if err != nil || year != 0 {
		return games, err
	}
	for i, g := range games {
		if g.start.Year() != games[0].start.Year() {
			return games[:i], nil
		}
	}
	return games, nil
}

func readPlayerRows(src io.Reader, year int) ([]match, error) {
	loc, err := time.LoadLocation("Europe/Berlin")
	if err != nil {
		return nil, err
	}
	reader := csv.NewReader(src)
	fields, err := reader.Read()
	if err != nil {
		return nil, errors.New("cannot read the player export header")
	}
	idx := map[string]int{}
	for i, k := range fields {
		idx[k] = i
	}
	required := []string{"gameId", "startUTC", "role", "champion"}
	for i := 0; i < 6; i++ {
		required = append(required, fmt.Sprint("item", i), fmt.Sprint("playerAugment", i+1))
	}
	for _, k := range required {
		if _, ok := idx[k]; !ok {
			return nil, fmt.Errorf("missing column %s", k)
		}
	}
	seen := map[int64]bool{}
	byMatch := map[int64]map[int]encounter{}
	type key struct {
		id       int64
		champion int
		role     string
	}
	counted := map[key]bool{}
	var games []match
	for {
		row, e := reader.Read()
		if e == io.EOF {
			break
		}
		if e != nil {
			return nil, errors.New("invalid player export row")
		}
		// Filter every participant before collecting encounters or selecting
		// the latest year. Pre-0.13 exports contain Mayhem only.
		queue := 2400
		if pos, ok := idx["queue"]; ok {
			if queue, e = strconv.Atoi(row[pos]); e != nil || ModeOf(int64(queue)) == "" {
				continue
			}
		}
		role := row[idx["role"]]
		champion, _ := strconv.Atoi(row[idx["champion"]])
		if role != "self" && (champion <= 0 || (role != "ally" && role != "enemy")) {
			continue
		}
		t, e := time.Parse(time.RFC3339, row[idx["startUTC"]])
		if e != nil {
			continue
		}
		t = t.In(loc)
		if year > 0 && t.Year() != year {
			continue
		}
		id, e := strconv.ParseInt(row[idx["gameId"]], 10, 64)
		if e != nil || id <= 0 || role == "self" && seen[id] {
			continue
		}

		items := []int{}
		special := champion == 22 || champion == 35
		if role == "self" || special {
			for i := 0; i < 6; i++ {
				if n, e := strconv.Atoi(row[idx[fmt.Sprint("item", i)]]); e == nil && n > 0 {
					items = append(items, n)
				}
			}
		}
		if byMatch[id] == nil {
			byMatch[id] = map[int]encounter{}
		}
		if role != "self" || special {
			k := key{id, champion, role}
			if !counted[k] {
				c := byMatch[id][champion]
				c.add(role, special && magicBuild(items))
				byMatch[id][champion] = c
				counted[k] = true
			}
		}
		if role != "self" {
			continue
		}
		seen[id] = true
		g := match{Queue: queue, Champion: champion, start: t, Minute: t.Minute(), Date: t.Format("2006-01-02"), Hour: t.Hour(), Items: items, Augments: []int{}, encounters: byMatch[id]}
		g.gameID = id
		for i := 0; i < 6; i++ {
			if n, e := strconv.Atoi(row[idx[fmt.Sprint("playerAugment", i+1)]]); e == nil && n > 0 {
				g.Augments = append(g.Augments, n)
			}
		}
		g.Stats = map[string]int{}
		for _, k := range []string{"seconds", "won", "kills", "deaths", "assists", "damage", "taken", "pentas", "quadras", "gold", "spree", "topDamage", "placement"} {
			if pos, ok := idx[k]; ok {
				if n, e := strconv.Atoi(row[pos]); e == nil && n >= 0 && n <= 1<<31 && !((k == "seconds" || k == "placement") && n == 0) && !((k == "won" || k == "topDamage") && n > 1) {
					g.Stats[k] = n
				}
			}
		}
		games = append(games, g)
	}
	if len(games) == 0 {
		return nil, errors.New("no dated personal matches for this year")
	}
	sort.SliceStable(games, func(i, j int) bool {
		return games[i].start.After(games[j].start)
	})
	return games, nil
}

// Write includes only the player's dated matches and selected social results.
// Game IDs, account IDs and private cache links stay out of the HTML.
func Write(dir string, year int) (string, error) {
	return Build(dir, year, false)
}

// Build regenerates a snapshot from trusted templates, including only aggregate
// build counts for allies and opponents in the selected personal matches.
func Build(dir string, year int, offline bool) (string, error) {
	return buildReports(dir, year, offline, nil, "")
}

// BuildYears returns the newest report. Only requested years can contribute.
func BuildYears(dir string, years []YearCount, offline bool) (string, error) {
	return BuildYearsLocalized(dir, years, offline, "")
}

// BuildYearsLocalized keeps all sibling reports in the same initial language.
func BuildYearsLocalized(dir string, years []YearCount, offline bool, language string) (string, error) {
	if language != "" && language != "zh" && language != "en" {
		return "", errors.New("invalid report language")
	}
	if len(years) == 0 {
		return "", errors.New("no years to build")
	}
	return buildReports(dir, 0, offline, years, language)
}

func buildReports(dir string, year int, offline bool, requested []YearCount, language string) (string, error) {
	b, err := os.ReadFile(filepath.Join(dir, "summary.json"))
	if err != nil {
		return "", err
	}
	var info struct {
		Region    string
		Simulated bool
	}
	if json.Unmarshal(b, &info) != nil || (info.Region != "EUW1" && info.Region != "EUN1") {
		return "", errors.New("expected an EUW1 or EUN1 probe summary")
	}
	f, err := os.Open(filepath.Join(dir, "players.csv"))
	if err != nil {
		return "", err
	}
	defer f.Close()
	games, err := readPlayerRows(f, year)
	if err != nil {
		return "", err
	}
	snapshot, err := loadSocial(dir)
	if err != nil {
		return "", err
	}
	reports, err := splitReports(games, snapshot, requested)
	if err != nil {
		return "", err
	}
	var path string
	for i := len(reports) - 1; i >= 0; i-- {
		// Keep the rendered catalog and illustration bytes local to this iteration.
		d := reports[i]
		d.Region = info.Region
		d.Simulated = info.Simulated
		d.Language = language
		d.Offline = offline
		path, err = d.writeHTML(dir, nil)
		if err != nil {
			return "", err
		}
	}
	return path, nil
}

func (d *recap) writeHTML(dir string, options *ReportOptions) (string, error) {
	anonymous := options != nil && options.Privacy == "anonymous"
	filename := ReportFilename(d.Year, d.Offline)
	if options != nil {
		d.Language, d.Edition = options.Language, options.Edition
		scope := "mixed"
		if len(options.Modes) == 1 {
			scope = options.Modes[0]
		}
		filename = fmt.Sprintf("LOLReport-%d-%s-%s-%s.html", d.Year, scope, options.Edition, options.Privacy)
		if d.Simulated {
			filename = "LOLReport-Sample.html"
		}
	}
	var catalog map[string][]string
	raw, err := assets.ReadFile("assets/catalog.json")
	if err != nil {
		return "", err
	}
	if err = json.Unmarshal(raw, &catalog); err != nil {
		return "", err
	}
	d.Catalog = map[string][]string{}
	roleData, e := assets.ReadFile("assets/roles.json")
	if e != nil {
		return "", e
	}
	if e = json.Unmarshal(roleData, &d.Roles); e != nil {
		return "", e
	}
	raw, err = assets.ReadFile("assets/collection.json")
	if err != nil {
		return "", err
	}
	if err = json.Unmarshal(raw, &d.Collection); err != nil {
		return "", err
	}
	tiers := d.Collection.Tiers
	d.Collection.Tiers = make(map[int]string)
	include := func(prefix string, n int) {
		key := prefix + strconv.Itoa(n)
		if entry, ok := catalog[key]; ok {
			d.Catalog[key] = entry
			if prefix == "a" && tiers[n] != "" {
				d.Collection.Tiers[n] = tiers[n]
			}
		}
	}
	for _, id := range d.Collection.Champions {
		include("c", id)
	}
	for _, id := range d.Collection.Augments {
		include("a", id)
	}
	d.Rankings = championStandings(d.Games)
	d.Modes = modeViews(d.Games)
	illustrate := map[int]bool{}
	includeChampion := func(id int) {
		include("c", id)
		illustrate[id] = true
	}
	boards := []standings{d.Rankings}
	for _, m := range d.Modes {
		boards = append(boards, m.Rankings)
	}
	for _, board := range boards {
		for _, rows := range [][]standing{board.Ally, board.Enemy} {
			for _, row := range rows {
				includeChampion(row.Champion)
			}
		}
	}
	d.Builds = unusualBuilds(d.Games, "mayhem")
	include("c", 22)
	include("c", 35)
	d.Queues = map[int]Queue{}
	for _, g := range d.Games {
		d.Queues[g.Queue], _ = QueueOf(int64(g.Queue))
		includeChampion(g.Champion)
		if g.Roster != nil {
			for _, id := range g.Roster.Picks {
				includeChampion(id)
			}
		}
		for _, n := range g.Items {
			include("i", n)
		}
		for _, n := range g.Augments {
			include("a", n)
		}
	}
	if err := d.loadArt(illustrate); err != nil {
		return "", err
	}
	if err := d.loadComparisonArt(); err != nil {
		return "", err
	}
	if err := d.loadChampionModels(); err != nil {
		return "", err
	}
	if !anonymous {
		d.IdleLibrary = findIdleLibrary(dir, d.ChampionArt)
	}
	raw, err = assets.ReadFile("assets/lab.json")
	if err != nil {
		return "", err
	}
	var ref labReference
	if err = json.Unmarshal(raw, &ref); err != nil {
		return "", err
	}
	d.Lab.Tags = make(map[int][]string)
	for _, g := range d.Games {
		for _, id := range g.Augments {
			if tags := ref.Tags[id]; len(tags) > 0 {
				d.Lab.Tags[id] = tags
			}
		}
	}
	d.Lab.CoreItems = []int{}
	for _, id := range ref.CoreItems {
		if _, ok := d.Catalog["i"+strconv.Itoa(id)]; ok {
			d.Lab.CoreItems = append(d.Lab.CoreItems, id)
		}
	}
	var payload []byte
	if anonymous {
		payload, err = d.anonymousPayload(*options)
	} else {
		payload, err = json.Marshal(d)
	}
	if err != nil {
		return "", err
	}
	var parts []string
	for key, file := range map[string]string{
		"__BACKGROUNDS__": "backgrounds.js", "__BACKGROUND_STYLE__": "backgrounds.css",
		"__PARTICLES__": "particles.js",
		"__SCENES__":    "scenes.js", "__SCENE_STYLE__": "scenes.css", "__SCENE_ART__": "scenes.svg",
		"__CINEMA__": "cinema.js", "__CINEMA_STYLE__": "cinema.css",
		"__ENVIRONMENTS__": "environments.js", "__ENVIRONMENT_STYLE__": "environments.css",
		"__MODE_STORIES__": "mode-stories.js", "__MODE_STORY_STYLE__": "mode-stories.css",
		"__VAULT__": "vault.js", "__VAULT_FACTS__": "vault-facts.js", "__VAULT_ART__": "vault-art.js",
		"__VAULT_VIEWS__": "vault-views.js", "__VAULT_PRINT__": "vault-print.js", "__VAULT_STYLE__": "vault.css",
		"__COMPARE__": "compare.js", "__COMPARE_FACTS__": "compare-facts.js", "__COMPARE_VIEWS__": "compare-views.js", "__COMPARE_STYLE__": "compare.css",
		"__ANALYSIS__": "analysis.js", "__ANALYSIS_FACTS__": "analysis-facts.js", "__ANALYSIS_CHARTS__": "analysis-charts.js", "__ANALYSIS_STYLE__": "analysis.css",
		"__GALLERY__": "gallery.js", "__GALLERY_FACTS__": "gallery-facts.js", "__GALLERY_STYLE__": "gallery.css",
		"__CHRONICLE__": "chronicle.js", "__CHRONICLE_FACTS__": "chronicle-facts.js", "__CHRONICLE_STYLE__": "chronicle.css",
		"__MEMOIR__": "memoir.js", "__MEMOIR_STYLE__": "memoir.css", "__MEMOIR_FACTS__": "memoir-facts.js",
		"__MEMOIR_PLAY__": "memoir-play.js", "__MEMOIR_PLAY_STYLE__": "memoir-play.css",
		"__MEMOIR_CARD__": "memoir-card.js", "__MEMOIR_CARD_STYLE__": "memoir-card.css",
		"__MEMORIES__": "memories.js", "__MEMORIES_STYLE__": "memories.css", "__DUO_MEMORIES_STYLE__": "duo-memories.css",
		"__PERSONALITY__": "personality.js", "__PERSONALITY_STYLE__": "personality.css",
		"__INSIGNIA__": "insignia.js", "__INSIGNIA_STYLE__": "insignia.css",
		"__VISUALS_STYLE__": "visuals.css",
		"__SHOWCASE__":      "showcase.js", "__SHOWCASE_STYLE__": "showcase.css",
		"__STAGE__": "stage.js", "__OWL__": "owl.js", "__FOUNDRY__": "foundry.js",
		"__STUDIO__": "studio.js", "__STAGE_DESIGN__": "stage-design.js",
		"__ENGINE__": "vendor/renderer.min.js", "__ENGINE_LICENSE__": "vendor/THREE-LICENSE.txt",
		"__PROLOGUE__": "prologue.js", "__PROLOGUE_STYLE__": "prologue.css", "__HORIZON__": "horizon.svg",
		"__SCORE__": "score.js", "__MOVEMENTS__": "movements.js", "__SOUNDTRACK__": "soundtrack.js", "__AUDIO__": "audio.js", "__AUDIO_STYLE__": "audio.css",
		"__SHARE_STYLE__": "share.css", "__SHARE__": "share.js",
		"__STORY_ARC__": "story-arc.js", "__STORY_INDEX__": "story-index.js", "__STORY_INDEX_STYLE__": "story-index.css",
		"__LOBBY_FACTS__": "lobby-facts.js", "__LOBBY__": "lobby.js", "__LOBBY_STYLE__": "lobby.css",
		"__OVERVIEW__": "overview.js", "__OVERVIEW_STYLE__": "overview.css",
		"__CREST__":  "crest.js",
		"__THEMES__": "themes.js", "__THEMES_STYLE__": "themes.css",
		"__LAYOUTS__": "layouts.js", "__LAYOUTS_STYLE__": "layouts.css",
		"__EXPLORER__": "explorer.js", "__HISTORY__": "history.js", "__EXPLORER_STYLE__": "explorer.css",
		"__DASHBOARD_FACTS__": "dashboard-facts.js", "__DASHBOARD__": "dashboard.js", "__DASHBOARD_STYLE__": "dashboard.css",
		"__MOTION__": "motion.js", "__MOTION_STYLE__": "motion.css",
		"__NARRATIVE__": "narrative.js", "__NARRATIVE_STYLE__": "narrative.css",
		"__CURATION__": "curation.js", "__CURATION_STYLE__": "curation.css",
		"__AWARDS__": "awards.js", "__CEREMONY__": "ceremony.js", "__CEREMONY_STYLE__": "ceremony.css", "__CUP__": "cup.svg", "__MARQUEE__": "marquee.svg",
		"__POSTERS__": "posters.js", "__POSTERS_STYLE__": "posters.css",
		"__LAB__": "lab.js", "__LAB_STYLE__": "lab.css",
		"__SOCIAL__": "social.js", "__SOCIAL_STYLE__": "social.css",
		"__DUO__": "duo.js", "__TROPHIES__": "trophies.js", "__CELEBRATION__": "celebration.css",
		"__COLLECTIONS__": "collections.js", "__HONOURS__": "honours.js", "__FEATURES__": "features.css",
		"__CHAPTERS__": "chapters.js", "__STORY__": "story.js", "__STORY_STYLE__": "story.css",
		"__STYLE__": "style.css", "__MODES__": "modes.js", "__JS__": "app.js", "__FONT__": "assets/outfit.woff2", "__COVER__": "assets/cover.webp",
		"__PORO__": "assets/poro.webp", "__OFL__": "assets/OFL.txt"} {
		v, e := assets.ReadFile(file)
		if e != nil {
			return "", e
		}
		s := string(v)
		if strings.HasSuffix(file, ".webp") || strings.HasSuffix(file, ".woff2") {
			s = base64.StdEncoding.EncodeToString(v)
		}
		parts = append(parts, key, s)
	}
	tmpl, err := assets.ReadFile("page.html")
	if err != nil {
		return "", err
	}
	// Export from an empty, trusted document. A live page can contain names in
	// dialogs, input values, hidden story slides and browser-added markup.
	frame := strings.NewReplacer(parts...).Replace(string(tmpl))
	before, after, ok := strings.Cut(frame, "__DATA__")
	if !ok || !strings.Contains(before, "__SHARE_FRAME__") {
		return "", errors.New("invalid report template")
	}
	path := filepath.Join(dir, filename)
	standalone := strings.Replace(before, "__SHARE_FRAME__", "", 1)
	if anonymous {
		return path, os.WriteFile(path, []byte(standalone+string(payload)+after), 0600)
	}
	shell, err := json.Marshal([2]string{standalone, after})
	if err != nil {
		return "", err
	}
	embedded := `<script id="share-frame" type="application/json">` + string(shell) + "</script>"
	if d.IdleLibrary != nil {
		before = strings.Replace(before, "connect-src 'none'", "frame-src file:; connect-src 'none'", 1)
	}
	html := strings.Replace(before, "__SHARE_FRAME__", embedded, 1) + string(payload) + after
	return path, os.WriteFile(path, []byte(html), 0600)
}

// ReportFilename matches the sibling links in overview.js and compare.js.
func ReportFilename(year int, offline bool) string {
	suffix := ""
	if offline {
		suffix = "-offline"
	}
	return fmt.Sprintf("LOLReport-%d%s.html", year, suffix)
}
