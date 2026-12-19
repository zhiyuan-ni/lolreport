// Package desktop runs the Windows report center and command-line tools.
package desktop

import (
	"aramreport/probe/annual"
	"bufio"
	"context"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"os"
	"os/signal"
	"path/filepath"
	"regexp"
	"sort"
)

const version = "0.60.0"

func demo() *report {
	r := newReport("DEMO")
	r.LCU = source{Pages: 1, UniqueIDs: 1, Listed2400: 1, Stop: "simulated data"}
	r.Stop = "Offline demo using simulated records"
	r.Checked = 1
	r.UniqueIDs = 1
	participants := []any{}
	for i := 1; i <= 10; i++ {
		s := object{"item0": 3000 + i, "item1": 0, "playerAugment1": 2129, "playerAugment2": 0}
		if i == 10 {
			delete(s, "playerAugment1")
			delete(s, "playerAugment2")
		}
		p := object{"participantId": i, "teamId": 100 + 100*((i-1)/5), "championId": i, "stats": s}
		if i == 1 {
			p["puuid"] = "demo"
		}
		participants = append(participants, p)
	}
	g, _ := analyze(object{"gameId": 123, "queueId": 2400, "participants": participants}, 123, "EUW1", "demo")
	r.from[123] = origins{LCU: true}
	r.add(g, true, false)
	r.games = []game{g}
	return r
}

// Both the desktop center and the CLI use the same account checks, detail cache and merge.
func collectMatches(ctx context.Context, c *client, root, mode string, refresh bool, progress func(scanProgress)) (*report, *historyDB, error, bool) {
	r := newReport(c.platform)
	r.progress = progress
	auto := mode == "auto"
	var e error
	allowOpen := true
	scanMode := mode
	if auto {
		scanMode = "deep"
		r.Automatic = true
		r.social, e = c.readFriends(ctx)
		if e != nil {
			fmt.Println("Current friends unavailable. Social chapters will be omitted.")
		} else {
			fmt.Println("Using current friends for the private recap. The year card excludes player names.")
		}
	}
	history, historyErr := r.useHistory(ctx, root, c)
	r.notifyScan("listing", 0)
	r.scan(ctx, c, scanMode, refresh, root)
	if auto {
		if r.social != nil && r.Stop == "Processed the visible match list" && ctx.Err() == nil {
			r.notifyScan("friends", r.UniqueIDs)
			r.social.profileDir = cacheDir(root, c)
			if !refresh {
				r.social.restoreRivals(root)
			}
			lookups := r.social.resolveRivals(ctx, c, r.games)
			if r.Collection != nil {
				r.Collection.RivalLookups = lookups
			}
		}
		// A user may switch accounts while the client is fetching details.
		// Do not display a prior account's report in the new session.
		if ctx.Err() != nil || r.Stop == "the signed-in account changed" {
			r.Automatic, auto, allowOpen = false, false, false
		} else if err := c.account(ctx); err != nil {
			fmt.Println("Cannot recheck the account. Saving progress without opening the browser.")
			r.Automatic, auto, allowOpen = false, false, false
			r.Stop = err.Error()
		}
	}
	if history != nil && ctx.Err() == nil && r.canSyncHistory() {
		// A list containing only custom games can still retract old records.
		// Automatic mode already verified the connected profile above.
		if !auto {
			if err := c.account(ctx); err != nil {
				historyErr = err
				r.Stop = err.Error()
				allowOpen = false
			}
		}
		if historyErr == nil {
			r.notifyScan("saving", r.UniqueIDs)
			historyErr = r.syncHistory(ctx, history)
		}
		if s := r.History; s != nil {
			fmt.Printf("Local history | %d added | %d updated | %d total\n", s.Added, s.Updated, s.Total)
		}
	}
	return r, history, historyErr, allowOpen
}

func runCommand() error {
	dir := flag.String("dir", "", "League installation directory, recap folder or verified export to import in history mode")
	year := flag.Int("year", 0, "single recap year in Berlin time (default builds all available years and opens the newest)")
	root := flag.String("out", "", "report and cache directory (defaults to the executable folder)")
	defaultMode := "auto"
	if len(os.Args) == 1 {
		defaultMode = "center"
	}
	noWindow := flag.Bool("no-window", false, "print the local report center address instead of launching a window")
	offline := flag.Bool("offline", false, "start the report center without contacting League")
	mode := flag.String("mode", defaultMode, "center / auto / lcu / deep / demo / logs / recap / history")
	profile := flag.String("profile", "", "private-cache folder name for offline history on a shared installation")
	list := flag.Bool("list", false, "list stored years and mode totals in history mode")
	open := flag.Bool("open", false, "open the generated page in the default browser")
	refresh := flag.Bool("refresh", false, "ignore cached results and fetch match details again")
	flag.Parse()
	fmt.Println("LOLReport v" + version + "  |  EUW / EUNE  |  Personal match history")
	if *root == "" {
		exe, e := os.Executable()
		if e != nil {
			return e
		}
		*root = filepath.Dir(exe)
	}
	auto := *mode == "auto"
	if auto {
		fmt.Println("To scan matches, open the League of Legends client, sign in on EUW or EUNE and stay in the lobby until the scan finishes.")
		fmt.Println("Reading your EU history through Riot SGP and the League client. The recap will open automatically.")
		fmt.Println("Loading match summaries in batches. Later scans reuse saved details and archived matches.")
	}
	var r *report
	var history *historyDB
	var historyErr error
	if *year < 0 || *year > 9999 {
		return fmt.Errorf("invalid recap year")
	}
	if *mode != "history" && (*profile != "" || *list) {
		return fmt.Errorf("use -profile and -list with -mode history")
	}
	if *mode != "center" && (*noWindow || *offline) {
		return fmt.Errorf("use -no-window and -offline with -mode center")
	}
	switch *mode {
	case "center":
		ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt)
		defer stop()
		return runCenter(ctx, *root, *dir, *offline, *noWindow)
	case "history":
		return runHistory(context.Background(), *root, *profile, *dir, *year, *list, *open, false)
	case "recap":
		if *dir == "" {
			return fmt.Errorf("select an existing report folder with -dir")
		}
		return writeRecap(*dir, *year, *open, false)
	case "demo":
		r = demo()
	case "auto", "lcu", "deep", "logs":
		b, installDir, e := lockFile(*dir)
		if e != nil && auto && *dir == "" {
			if profileDir, err := selectProfile(*root, ""); err == nil {
				if _, err = os.Stat(filepath.Join(profileDir, historyFile)); err == nil {
					if err = runHistory(context.Background(), *root, "", "", *year, false, true, true); err == nil {
						return nil
					}
					fmt.Println("Local history unavailable.", err)
				}
			}
			if saved := lastAuto(*root); saved != "" {
				fmt.Println("League is offline. Rebuilding the last local snapshot.")
				return writeRecap(saved, *year, true, true)
			}
		}
		if e != nil {
			return e
		}
		c, e := connect(b)
		if e != nil {
			return e
		}
		c.installDir = installDir
		ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt)
		defer stop()
		if e = c.init(ctx); e != nil {
			return e
		}
		fmt.Printf("Connected to %s. Stay on this account. Press Ctrl+C to stop and save progress.\n", c.platform)
		var allowOpen bool
		r, history, historyErr, allowOpen = collectMatches(ctx, c, *root, *mode, *refresh, nil)
		if history != nil {
			defer history.Close()
		}
		if !allowOpen {
			auto, *open = false, false
		}
	default:
		return fmt.Errorf("use -mode center, auto, lcu, deep, demo, logs, recap or history")
	}
	if !auto {
		fmt.Print(r.text())
	}
	path, e := r.save(*root)
	if e != nil {
		return fmt.Errorf("Cannot save the report. Extract the archive to a writable folder and try again (%w)", e)
	}
	fmt.Println("\nReport folder", path)
	if auto && history != nil && r.History != nil && r.Matches > 0 {
		historyErr = history.remember(context.Background(), *root, path)
	}
	if *mode != "demo" && r.Matches > 0 {
		if err := r.writeAnnual(path, *year, auto || *open, false); err != nil {
			return err
		}
	}
	if auto && r.Matches == 0 {
		return fmt.Errorf("No confirmed personal matches. See summary.txt in the report folder.")
	}
	if historyErr != nil {
		return fmt.Errorf("scan export saved but local history sync failed (%w)", historyErr)
	}
	if auto {
		return nil
	}
	if r.Failed > 0 || r.Pending > 0 || r.UniqueIDs == 0 || r.SGP.incomplete() || r.LCU.incomplete() || r.GameLogs.incomplete() || *mode == "auto" {
		return errIncomplete
	}
	return nil
}

var errIncomplete = errors.New("Scan incomplete. Review summary.txt in the report folder.")
var autoFolder = regexp.MustCompile(`^[0-9]{8}-[0-9]{6}\.[0-9]{3}-(EUW1|EUN1)$`)

// Only rebuild a prior automatic report on a single-profile installation.
// Never execute an HTML file discovered on disk.
func lastAuto(root string) string {
	profiles, err := os.ReadDir(filepath.Join(root, "private-cache"))
	if err != nil || len(profiles) != 1 || !profiles[0].IsDir() {
		return ""
	}
	dir := filepath.Join(root, "reports")
	entries, _ := os.ReadDir(dir)
	for i := len(entries) - 1; i >= 0; i-- {
		e := entries[i]
		if !e.IsDir() || !autoFolder.MatchString(e.Name()) {
			continue
		}
		folder := filepath.Join(dir, e.Name())
		var s summary
		raw, err := os.ReadFile(filepath.Join(folder, "summary.json"))
		if err == nil && json.Unmarshal(raw, &s) == nil && s.Automatic && (s.Matches > s.Modes["custom"] || s.Mayhem > 0) {
			if _, err := os.Stat(filepath.Join(folder, "players.csv")); err == nil {
				return folder
			}
		}
	}
	return ""
}
func writeRecap(dir string, year int, open, offline bool) error {
	path, err := annual.Build(dir, year, offline)
	return finishRecap(path, err, open)
}

func (r *report) writeAnnual(dir string, year int, open, offline bool) error {
	path, err := r.buildAnnual(dir, year, offline, "")
	return finishRecap(path, err, open)
}
func (r *report) buildAnnual(dir string, year int, offline bool, language string) (string, error) {
	if year > 0 {
		return annual.Build(dir, year, offline)
	}
	counts := map[int]int{}
	for _, g := range r.games {
		if g.Start > 0 && g.recapped() {
			counts[historyYear(g)]++
		}
	}
	var years []annual.YearCount
	for y, n := range counts {
		years = append(years, annual.YearCount{Year: y, Matches: n})
	}
	sort.Slice(years, func(i, j int) bool { return years[i].Year > years[j].Year })
	return annual.BuildYearsLocalized(dir, years, offline, language)
}

func finishRecap(path string, err error, open bool) error {
	if err != nil {
		return fmt.Errorf("could not create the annual recap (%w)", err)
	}
	fmt.Println("Annual recap", path)
	if open {
		path, err = filepath.Abs(path)
		if err != nil {
			return err
		}
		if err := openBrowser(path); err != nil {
			return fmt.Errorf("could not open the default browser. Open the HTML above manually (%w)", err)
		}
	}
	return nil
}

// Run handles the process arguments and returns the exit status for the launcher.
func Run() int {
	if e := runCommand(); e != nil {
		fmt.Println("Error -", e)
		if len(os.Args) == 1 && !errors.Is(e, errIncomplete) {
			fmt.Print("\nPress Enter to close > ")
			_, _ = bufio.NewReader(os.Stdin).ReadString('\n')
		}
		return 1
	}
	return 0
}
