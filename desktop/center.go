package desktop

import (
	"aramreport/probe/annual"
	"context"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"sort"
	"sync"
	"time"
)

// All display data is a projection of verified self records. No client credentials,
// cache keys, game IDs, filesystem paths or roster fields cross the local API.
type centerPick struct {
	ID      int
	Names   [2]string
	Matches int
}
type centerMode struct {
	Key                  string
	Names                [2]string
	Matches, Wins, Known int
	Hero                 int
}
type centerYear struct {
	Year, Matches, Wins, Known, Days, Champions int
	Last                                        string
	Heroes                                      []centerPick
	Modes                                       []centerMode
}
type centerProfile struct {
	key                    string
	ID, Region             string
	Connected, Unavailable bool
	Years                  []centerYear
	Recent                 *recentPreview `json:",omitempty"`
}

func profileCode(key string) string {
	h := sha256.Sum256([]byte("center/" + key))
	return fmt.Sprintf("%X", h[:6])
}

func centerYears(games []game) []centerYear {
	type bucket struct {
		centerYear
		picks   map[int]int
		modes   map[string]*centerMode
		leaders map[string]map[int]int
		dates   map[string]bool
	}
	groups := map[int]*bucket{}
	for _, g := range games {
		if g.Start <= 0 || !g.recapped() {
			continue
		}
		hero := int(ownerRow(g).Champion)
		y := historyYear(g)
		if hero <= 0 || y < 1 || y > 9999 {
			continue
		}
		b := groups[y]
		if b == nil {
			b = &bucket{centerYear: centerYear{Year: y}, picks: map[int]int{}, modes: map[string]*centerMode{}, leaders: map[string]map[int]int{}, dates: map[string]bool{}}
			groups[y] = b
		}
		key := annual.ModeOf(g.Queue)
		if b.modes[key] == nil {
			b.modes[key] = &centerMode{Key: key, Names: annual.CenterModeNames(key)}
			b.leaders[key] = map[int]int{}
		}
		mode := b.modes[key]
		mode.Matches++
		b.leaders[key][hero]++
		b.Matches++
		if s := g.Personal; s != nil && (s.Won == 0 || s.Won == 1) {
			b.Known++
			b.Wins += int(s.Won)
			mode.Known++
			mode.Wins += int(s.Won)
		}
		date := time.UnixMilli(g.Start).In(berlin).Format(time.DateOnly)
		if date > b.Last {
			b.Last = date
		}
		b.dates[date] = true
		// The archive is newest first. Stable ties match the dashboard's first occurrence.
		if b.picks[hero] == 0 {
			b.Heroes = append(b.Heroes, centerPick{ID: hero, Names: annual.CenterHeroNames(hero)})
		}
		b.picks[hero]++
	}
	years := []centerYear{}
	for _, b := range groups {
		b.Days = len(b.dates)
		b.Champions = len(b.picks)
		for i, h := range b.Heroes {
			b.Heroes[i].Matches = b.picks[h.ID]
		}
		for _, mode := range annual.ModeNames() {
			key := mode[0]
			if m := b.modes[key]; m != nil {
				for _, pick := range b.Heroes {
					if b.leaders[key][pick.ID] > b.leaders[key][m.Hero] {
						m.Hero = pick.ID
					}
				}
				b.Modes = append(b.Modes, *m)
			}
		}
		sort.SliceStable(b.Heroes, func(i, j int) bool { return b.Heroes[i].Matches > b.Heroes[j].Matches })
		if len(b.Heroes) > 5 {
			b.Heroes = b.Heroes[:5]
		}
		sort.SliceStable(b.Modes, func(i, j int) bool { return b.Modes[i].Matches > b.Modes[j].Matches })
		years = append(years, b.centerYear)
	}
	sort.Slice(years, func(i, j int) bool { return years[i].Year > years[j].Year })
	return years
}

func readProfile(ctx context.Context, root, key string) (centerProfile, error) {
	p := centerProfile{key: key, ID: profileCode(key), Years: []centerYear{}}
	dir, err := selectProfile(root, key)
	if err != nil {
		return p, err
	}
	if _, err = os.Lstat(filepath.Join(dir, historyFile)); errors.Is(err, os.ErrNotExist) {
		// For a pre-database installation preview only a verified single-account
		// export. Migration still goes through loadHistory when the user opens it.
		folder := lastAuto(root)
		if folder == "" {
			return p, err
		}
		info, incoming, e := readExport(ctx, folder)
		if e != nil {
			return p, e
		}
		old, e := legacyHistory(ctx, dir)
		if e != nil {
			return p, e
		}
		if e = old.verify(incoming); e != nil {
			return p, e
		}
		p.Region = info.Region
		p.Years = centerYears(incoming.ordered())
		return p, nil
	}
	h, err := openHistory(ctx, dir, "", nil)
	if err != nil {
		return p, err
	}
	defer h.Close()
	p.Region = h.region
	set, err := h.read(ctx, 0)
	if err == nil {
		games := set.ordered()
		p.Years = centerYears(games)
		if len(games) > 0 {
			batch, scan, e := h.recentMatches(ctx, games)
			if e == nil {
				p.Recent = previewRecent(batch, scan)
			}
		}
	}
	return p, err
}

func centerProfiles(ctx context.Context, root, active, region string) ([]centerProfile, error) {
	entries, err := os.ReadDir(filepath.Join(root, "private-cache"))
	if err != nil && !errors.Is(err, os.ErrNotExist) {
		return nil, err
	}
	profiles := []centerProfile{}
	found := false
	for _, d := range entries {
		if err := ctx.Err(); err != nil {
			return nil, err
		}
		if !d.IsDir() || !profileKey.MatchString(d.Name()) {
			continue
		}
		p, err := readProfile(ctx, root, d.Name())
		if err != nil {
			if errors.Is(err, os.ErrNotExist) {
				continue
			}
			p.Unavailable = true
		}
		if active != "" && active == p.key {
			found = true
			if p.Region != "" && p.Region != region {
				p.Unavailable = true
			}
			p.Region = region
			p.Connected = true
		}
		profiles = append(profiles, p)
	}
	if active != "" && !found {
		profiles = append(profiles, centerProfile{key: active, ID: profileCode(active), Region: region, Connected: true, Years: []centerYear{}})
	}
	return profiles, nil
}

type centerJob struct {
	scanProgress
	Action, Status, Problem, Profile       string
	Year, Added, Updated, Unchanged, Files int
	Recent                                 int `json:",omitempty"`
	Bytes                                  int64
	Output                                 string       `json:",omitempty"`
	Viewer                                 string       `json:",omitempty"`
	Preview                                *dataPreview `json:",omitempty"`
}
type centerState struct {
	Version       string
	Settings      centerSettings
	Defaults      centerSettings
	SettingsIssue bool
	Offline       bool
	Detection     string
	Profiles      []centerProfile
	Library       *dataInventory `json:",omitempty"`
	Job           centerJob
}
type centerRequest struct {
	Settings            *centerSettings
	Language            string
	Profile             string
	Year                int
	Hero                int
	Kind, Source, Proof string
	Options             annual.ReportOptions
	files               inputFiles
}

type reportCenter struct {
	ctx     context.Context
	root    string
	detect  func(context.Context) (*client, error)
	open    func(string) error
	mu      sync.Mutex
	state   centerState
	view    *reportView
	cancel  context.CancelFunc
	workers sync.WaitGroup
	// Only the serialized report worker can access this session cache.
	recent  *centerBundle
	built   *builtReport
	plan    *dataPlan
	samples []string
}

func newCenter(ctx context.Context, root, dir string, offline bool) *reportCenter {
	settings, issue := readSettings(root)
	// A damaged file may have requested manual detection. Do not probe until
	// the user explicitly checks the client or saves new preferences.
	if issue {
		settings.Check = "manual"
	}
	hub := &reportCenter{ctx: ctx, root: root, open: openBrowser, state: centerState{
		Version: version, Offline: offline, Settings: settings, Defaults: defaultSettings(), SettingsIssue: issue, Profiles: []centerProfile{},
	}}
	if !offline {
		hub.detect = func(ctx context.Context) (*client, error) {
			raw, install, err := clientLock(ctx, dir)
			if err != nil {
				return nil, err
			}
			c, err := connect(raw)
			if err != nil {
				return nil, err
			}
			c.installDir = install
			if err = c.init(ctx); err != nil {
				var response *responseError
				if c.owner == "" && (errors.Is(err, errNoPlayer) || errors.As(err, &response) && (response.status == 404 || response.status == 503)) {
					return nil, errWaitingForLobby
				}
				return nil, err
			}
			return c, nil
		}
	}
	return hub
}

func (h *reportCenter) snapshot() centerState {
	h.mu.Lock()
	defer h.mu.Unlock()
	// Published profile slices are immutable until the next complete refresh.
	return h.state
}

func (h *reportCenter) progress(update scanProgress) {
	h.mu.Lock()
	h.state.Job.scanProgress = update
	h.mu.Unlock()
}

func (h *reportCenter) refresh(ctx context.Context) string {
	var active, region string
	status := "offline"
	if h.detect != nil {
		probe, stop := context.WithTimeout(ctx, 6*time.Second)
		c, err := h.detect(probe)
		status = detectionStatus(err)
		stop()
		if err == nil {
			active = filepath.Base(cacheDir(h.root, c))
			region = c.platform
		}
	}
	h.mu.Lock()
	h.state.Detection = status
	h.mu.Unlock()
	return h.indexProfiles(ctx, active, region)
}

func (h *reportCenter) indexProfiles(ctx context.Context, active, region string) string {
	profiles, err := centerProfiles(ctx, h.root, active, region)
	if err != nil {
		return "archive"
	}
	h.mu.Lock()
	h.state.Profiles = profiles
	h.state.Library = nil
	h.mu.Unlock()
	return ""
}

func (h *reportCenter) scan(ctx context.Context, p centerProfile) string {
	c, err := h.detect(ctx)
	if err != nil {
		return "connection"
	}
	if filepath.Base(cacheDir(h.root, c)) != p.key || p.Region != c.platform {
		return "changed"
	}
	r, history, err, valid := collectMatches(ctx, c, h.root, "auto", false, h.progress)
	if history != nil {
		defer history.Close()
	}
	if ctx.Err() != nil {
		return "canceled"
	}
	if !valid || !r.Automatic {
		return "changed"
	}
	if err != nil || history == nil {
		return "archive"
	}
	if r.History == nil {
		if r.Stop == noListedMatches {
			return "empty"
		}
		return "incomplete"
	}
	h.mu.Lock()
	h.state.Job.Added = r.History.Added
	h.state.Job.Updated = r.History.Updated
	h.state.Job.Unchanged = r.History.Unchanged
	h.state.Job.Recent = r.History.recent
	h.mu.Unlock()
	if r.Matches == 0 {
		return "empty"
	}
	// Save the verified social snapshot once. HTML is rendered on demand from
	// the archive so the player can choose any available year after a scan.
	path, err := r.save(h.root)
	if err != nil || history.remember(ctx, h.root, path) != nil {
		return "write"
	}
	if r.Failed > 0 || r.Pending > 0 {
		return "partial"
	}
	return ""
}

type centerBundle struct {
	input  [32]byte
	files  map[string][32]byte
	folder string
}

func bundleHash(file string) ([32]byte, error) {
	var sum [32]byte
	st, err := os.Lstat(file)
	if err != nil || !st.Mode().IsRegular() {
		return sum, errors.New("invalid report file")
	}
	f, err := os.Open(file)
	if err != nil {
		return sum, err
	}
	defer f.Close()
	digest := sha256.New()
	if _, err = io.Copy(digest, f); err != nil {
		return sum, err
	}
	copy(sum[:], digest.Sum(nil))
	return sum, nil
}
func (b *centerBundle) matches(input [32]byte) bool {
	if b == nil || b.input != input {
		return false
	}
	for name, want := range b.files {
		if got, err := bundleHash(filepath.Join(b.folder, name)); err != nil || got != want {
			return false
		}
	}
	return true
}

func (h *reportCenter) report(ctx context.Context, p centerProfile, year int, language string) string {
	db, err := loadHistory(ctx, h.root, p.key, "")
	if err != nil {
		return "archive"
	}
	defer db.Close()
	if db.region != p.Region {
		return "archive"
	}
	r, err := db.report(ctx, h.root, 0)
	if err != nil {
		return "archive"
	}
	names := map[string][32]byte{}
	for _, g := range r.games {
		names[annual.ReportFilename(historyYear(g), true)] = [32]byte{}
	}
	file := annual.ReportFilename(year, true)
	if _, ok := names[file]; !ok {
		return "empty"
	}
	// Reuse only output generated by this process, with identical verified inputs
	// and intact siblings. Never execute HTML found in a directory listing.
	key := sha256.New()
	encoder := json.NewEncoder(key)
	if encoder.Encode(language) != nil || encoder.Encode(p.key) != nil || encoder.Encode(r.games) != nil || encoder.Encode(r.snapshot) != nil {
		return "archive"
	}
	var input [32]byte
	copy(input[:], key.Sum(nil))
	if !h.recent.matches(input) {
		h.progress(scanProgress{Phase: "rendering", Matches: r.Matches})
		folder, err := r.save(h.root)
		if err != nil {
			return "write"
		}
		if _, err = r.buildAnnual(folder, 0, true, language); err != nil {
			return "render"
		}
		for name := range names {
			sum, err := bundleHash(filepath.Join(folder, name))
			if err != nil {
				return "render"
			}
			names[name] = sum
		}
		h.recent = &centerBundle{input: input, folder: folder, files: names}
	}
	if ctx.Err() != nil {
		return "canceled"
	}
	h.present(h.recent, file, p.ID)
	return ""
}

// Serialize jobs so that reports cannot read a partially updated profile.
func (h *reportCenter) start(action string, q centerRequest) bool {
	h.mu.Lock()
	defer h.mu.Unlock()
	if h.cancel != nil || h.ctx.Err() != nil {
		return false
	}
	var selected centerProfile
	for _, p := range h.state.Profiles {
		if p.ID == q.Profile {
			selected = p
			break
		}
	}
	phase := "checking"
	language := h.state.Settings.reportLanguage()
	manual := action == "startup" && h.state.Settings.Check == "manual" && !h.state.Offline
	if action == "startup" {
		action = "refresh"
	}
	var active, region string
	for _, p := range h.state.Profiles {
		if p.Connected {
			active, region = p.key, p.Region
		}
	}
	var plan *dataPlan
	var built *builtReport
	switch action {
	case "recent":
		if selected.Unavailable || selected.Recent == nil || q.Year != 0 || q.Source != "" {
			return false
		}
		phase = "reading"
	case "sample":
		if (q.Language != "zh" && q.Language != "en") || q.Profile != "" || q.Source != "" || q.Year != 0 {
			return false
		}
		phase = "rendering"
	case "compose":
		if selectionSize(selected, q.Options) == 0 {
			return false
		}
		q.Year = q.Options.Year
		phase = "reading"
	case "locate":
		if h.built == nil || h.built.profile != selected.ID || h.built.id != q.Source {
			return false
		}
		built = h.built
		phase = "folder"
	case "open":
		ok := false
		for _, y := range selected.Years {
			if y.Year == q.Year {
				ok = true
			}
		}
		if !ok || selected.Unavailable {
			return false
		}
		phase = "reading"
	case "scan":
		if h.detect == nil || !selected.Connected || selected.Unavailable {
			return false
		}
	case "library", "backup", "preview":
		if selected.Unavailable || (selected.ID == "" && (q.Profile != "" || action == "backup" || action == "preview" && q.Kind != "restore")) {
			return false
		}
		phase = "inventory"
		if action == "backup" {
			phase = "backup"
		}
		if action == "preview" {
			if q.Kind != "clean" && q.Kind != "import" && q.Kind != "restore" {
				return false
			}
			if q.Kind != "clean" && (q.Source == "") == (len(q.files) == 0) {
				return false
			}
			phase = "preview"
		}
	case "apply":
		if h.plan == nil || q.Proof != h.plan.preview.Proof || q.Profile != h.plan.target.ID {
			return false
		}
		plan = h.plan
		selected = plan.target
		phase = plan.preview.Action
	case "folder":
		phase = "folder"
	case "refresh":
	default:
		return false
	}
	h.plan = nil
	h.view = nil
	ctx, stop := context.WithCancel(h.ctx)
	h.cancel = stop
	h.state.Job = centerJob{Action: action, Profile: selected.ID, Year: q.Year, Status: "running", scanProgress: scanProgress{Phase: phase}}
	h.workers.Add(1)
	go func() {
		defer h.workers.Done()
		defer stop()
		var problem string
		switch action {
		case "recent":
			problem = h.openRecent(ctx, selected, language)
		case "sample":
			problem = h.openSample(ctx, q.Language)
		case "compose":
			problem = h.buildSelection(ctx, selected, q.Options)
		case "locate":
			problem = h.locateReport(built)
		case "refresh":
			if manual {
				h.mu.Lock()
				h.state.Detection = "manual"
				h.mu.Unlock()
				problem = h.indexProfiles(ctx, "", "")
			} else {
				problem = h.refresh(ctx)
			}
		case "library":
			problem = h.inventory(ctx, selected)
		case "preview":
			problem = h.previewData(ctx, selected, q)
		case "backup":
			problem = h.createBackup(ctx, selected)
			if problem == "" {
				problem = h.inventory(ctx, selected)
			}
		case "folder":
			dir, err := dataDirectory(h.root, "backups", true)
			if err != nil || h.open(dir) != nil {
				problem = "folder"
			}
		case "apply":
			problem = h.applyData(ctx, plan)
			if problem == "" || problem == "skipped" {
				if plan.preview.Action != "clean" {
					if warning := h.indexProfiles(ctx, active, region); warning != "" {
						problem = warning
					}
				}
				if warning := h.inventory(ctx, selected); problem == "" {
					problem = warning
				}
			}
		case "open":
			problem = h.report(ctx, selected, q.Year, language)
		case "scan":
			problem = h.scan(ctx, selected)
			if ctx.Err() == nil {
				if warning := h.refresh(ctx); problem == "" {
					problem = warning
				}
			}
		}
		h.mu.Lock()
		defer h.mu.Unlock()
		job := &h.state.Job
		job.Status = "done"
		if ctx.Err() != nil {
			job.Status = "canceled"
		} else if problem != "" {
			job.Status = "error"
			job.Problem = problem
		}
		h.cancel = nil
	}()
	return true
}

func (h *reportCenter) stopScan() bool {
	h.mu.Lock()
	defer h.mu.Unlock()
	if h.cancel == nil || h.state.Job.Action != "scan" || h.state.Job.Phase == "saving" {
		return false
	}
	h.cancel()
	return true
}
