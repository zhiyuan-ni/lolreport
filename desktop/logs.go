package desktop

import (
	"aramreport/probe/annual"
	"context"
	"fmt"
	"io"
	"io/fs"
	"os"
	"path/filepath"
	"regexp"
)

type logSummary struct {
	Files, Skipped, UniqueIDs, ExtraIDs, ExtraMayhem, ExtraMatches int
	Stop                                                           string
}

const logsComplete = "Checked available game logs"

func (s *logSummary) incomplete() bool {
	return s != nil && s.Stop != logsComplete
}

var (
	logGame     = regexp.MustCompile(`"-GameID=([0-9]+)"`)
	logPlatform = regexp.MustCompile(`"-PlatformID=([^"]+)"`)
	logPlayer   = regexp.MustCompile(`\bPUUID\(([A-Za-z0-9_-]+)\) ConnectionState\(`)
)

// Read only the launch metadata and player markers at the start of the log.
// A shared installation may contain matches from different accounts.
func logID(r io.Reader, region, owner string) int64 {
	header, err := io.ReadAll(io.LimitReader(r, 64<<10))
	if err != nil || owner == "" || region == "" {
		return 0
	}
	games := logGame.FindAllSubmatch(header, 2)
	platforms := logPlatform.FindAllSubmatch(header, 2)
	players := logPlayer.FindAllSubmatch(header, 2)
	if len(games) != 1 || len(platforms) != 1 || len(players) != 1 ||
		string(platforms[0][1]) != region || string(players[0][1]) != owner {
		return 0
	}
	return number(string(games[0][1]))
}

func (r *report) listLogs(ctx context.Context, c *client) {
	s := &logSummary{Stop: logsComplete}
	r.GameLogs = s
	defer func() {
		r.UniqueIDs = len(r.order)
		fmt.Printf("Game logs | %d matching IDs | %d additional IDs | %s\n", s.UniqueIDs, s.ExtraIDs, s.Stop)
	}()
	if err := c.account(ctx); err != nil {
		s.Stop = err.Error()
		return
	}
	root, err := os.OpenRoot(filepath.Join(c.installDir, "Logs", "GameLogs"))
	if err != nil {
		s.Stop = "Cannot open the local game log directory"
		return
	}
	defer root.Close()
	entries, err := fs.ReadDir(root.FS(), ".")
	if err != nil {
		s.Stop = "Cannot list local game logs"
		return
	}
	// League names these directories by timestamp. Prefer recent games on cancellation.
	for i := len(entries) - 1; i >= 0; i-- {
		dir := entries[i]
		if ctx.Err() != nil {
			s.Stop = "Scan canceled"
			return
		}
		if !dir.IsDir() {
			continue
		}
		name := dir.Name()
		file, err := root.Open(filepath.Join(name, name+"_r3dlog.txt"))
		if err != nil {
			if !os.IsNotExist(err) {
				s.Stop = "Some game logs could not be opened"
			}
			continue
		}
		s.Files++
		id := logID(file, c.platform, c.owner)
		file.Close()
		if id <= 0 {
			s.Skipped++
			continue
		}
		src, exists := r.from[id]
		if src.Log || src.custom {
			continue
		}
		src.Log = true
		r.from[id] = src
		s.UniqueIDs++
		if !exists {
			s.ExtraIDs++
			r.order = append(r.order, id)
		}
		if s.UniqueIDs >= 20000 {
			s.Stop = "Reached the 20,000-record limit"
			return
		}
	}
	if s.UniqueIDs == 0 && s.Stop == logsComplete {
		s.Stop = "No matching game logs found"
	}
}

// The details must confirm the signed-in player exactly once. Queues outside
// the recap carry no player records and only add to the other-queue count.
func (g game) validLogDetail() bool {
	if annual.ModeOf(g.Queue) == "" {
		return true
	}
	return g.selfRows() == 1
}
