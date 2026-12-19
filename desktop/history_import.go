package desktop

import (
	"aramreport/probe/annual"
	"context"
	"encoding/csv"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"time"
)

// A profile's original detail files contain no account identifier. A
// pre-database export may join them only through matching self records.
func legacyHistory(ctx context.Context, dir string) (historySet, error) {
	set := historySet{map[int64]game{}, map[int64]bool{}}
	ids, err := cachedIDs(dir)
	if err != nil {
		return set, err
	}
	for _, id := range ids {
		if err := ctx.Err(); err != nil {
			return set, err
		}
		g, ok := readDetail(dir, id)
		if !ok {
			continue
		}
		if annual.IsCustomQueue(g.Queue) {
			set.excluded[id] = true
			continue
		}
		if historical(g) {
			set.games[id] = g
		}
	}
	return set, nil
}

type csvRow map[string]string

type exportReader func(name string) (io.ReadCloser, error)

func readHistoryCSV(open exportReader, file string, required []string, visit func(csvRow) error) error {
	f, err := open(file)
	if err != nil {
		return err
	}
	defer f.Close()
	r := csv.NewReader(f)
	header, err := r.Read()
	if err != nil {
		return errors.New("invalid history file header")
	}
	header[0] = strings.TrimPrefix(header[0], "\ufeff")
	row := csvRow{}
	for _, k := range header {
		if _, ok := row[k]; ok {
			return errors.New("duplicate history column")
		}
		row[k] = ""
	}
	for _, k := range required {
		if _, ok := row[k]; !ok {
			return fmt.Errorf("missing history column %s", k)
		}
	}
	for i := 2; ; i++ {
		fields, err := r.Read()
		if err == io.EOF {
			return nil
		}
		if err != nil {
			return fmt.Errorf("invalid history row %d", i)
		}
		for j, k := range header {
			row[k] = fields[j]
		}
		if err := visit(row); err != nil {
			return fmt.Errorf("history row %d (%w)", i, err)
		}
	}
}

var errRow = errors.New("invalid personal match data")

func (row csvRow) number(key string) int64 {
	n, err := strconv.ParseInt(row[key], 10, 64)
	if err != nil || n < 0 {
		return -1
	}
	return n
}

// The import path accepts only the private, structured export. In particular,
// no saved web page or arbitrary JSON payload is used as a game record.
func readExport(ctx context.Context, dir string) (summary, historySet, error) {
	return parseExport(ctx, func(name string) (io.ReadCloser, error) {
		return os.Open(filepath.Join(dir, name))
	})
}

func parseExport(ctx context.Context, open exportReader) (summary, historySet, error) {
	var info summary
	set := historySet{map[int64]game{}, map[int64]bool{}}
	f, err := open("summary.json")
	if err != nil {
		return info, set, err
	}
	defer f.Close()
	raw, err := io.ReadAll(io.LimitReader(f, 2<<20))
	if err != nil {
		return info, set, err
	}
	if json.Unmarshal(raw, &info) != nil || (info.Region != "EUW1" && info.Region != "EUN1") {
		return info, set, errProfile
	}
	columns := []string{"gameId", "startUTC", "participantId", "team", "role", "champion", "seconds", "won", "kills", "deaths", "assists"}
	err = readHistoryCSV(open, "players.csv", columns, func(row csvRow) error {
		if err := ctx.Err(); err != nil {
			return err
		}
		id := row.number("gameId")
		if id <= 0 {
			return errRow
		}
		queue := int64(mayhemQueue)
		if _, ok := row["queue"]; ok {
			queue = row.number("queue")
			if queue < 0 {
				return errRow
			}
		}
		if annual.IsCustomQueue(queue) {
			set.excluded[id] = true
			delete(set.games, id)
			return nil
		}
		if annual.ModeOf(queue) == "" || set.excluded[id] {
			return nil
		}
		when, e := time.Parse(time.RFC3339, row["startUTC"])
		if e != nil || when.UnixMilli() <= 0 {
			return errRow
		}
		g, known := set.games[id]
		if !known {
			g = game{ID: id, Queue: queue, Start: when.UnixMilli()}
		} else if g.Queue != queue || g.Start != when.UnixMilli() {
			return errConflict
		}
		p := player{Role: row["role"], Team: row.number("team"), Champion: row.number("champion"), Participant: row.number("participantId")}
		if len(g.Players) >= 32 {
			return errRow
		}
		for i := range p.Items {
			p.Items[i] = row.number("item" + strconv.Itoa(i))
		}
		for i := range p.Augments {
			p.Augments[i] = row.number("playerAugment" + strconv.Itoa(i+1))
		}
		if p.Role == "self" {
			if g.Personal != nil {
				return errConflict
			}
			s := &combatStats{}
			for i, field := range s.fields() {
				k := combatColumns[i]
				*field = row.number(k)
				if row[k] != "" && *field < 0 {
					return errRow
				}
			}
			if s.Won > 1 || s.TopDamage > 1 {
				return errRow
			}
			s.Placement = max(s.Placement, 0)
			g.Personal = s
		}
		g.Players = append(g.Players, p)
		set.games[id] = g
		return nil
	})
	if err != nil {
		return info, set, err
	}
	for id, g := range set.games {
		if g.Personal == nil {
			delete(set.games, id)
			continue
		}
		if !historical(g) {
			return info, set, errRow
		}
	}
	err = readHistoryCSV(open, "challenges.csv", []string{"gameId", "queue", "creationUTC", "gameStartTimestamp"}, func(row csvRow) error {
		id := row.number("gameId")
		g, ok := set.games[id]
		if !ok {
			return nil
		}
		if g.SummaryData != nil || g.Queue != row.number("queue") || row["creationUTC"] != g.date() {
			return errConflict
		}
		data := &summaryData{GameStartTimestamp: row.number("gameStartTimestamp"), Challenges: map[string]json.Number{}}
		for _, k := range challengeFields {
			if row[k] == "" {
				continue
			}
			var n json.Number
			if json.Unmarshal([]byte(row[k]), &n) != nil || n.String() != row[k] {
				return errRow
			}
			if x, e := n.Float64(); e != nil || x < 0 {
				return errRow
			}
			data.Challenges[k] = n
		}
		g.SummaryData = data
		set.games[id] = g
		return nil
	})
	if errors.Is(err, os.ErrNotExist) {
		err = nil
	}
	return info, set, err
}

func (s historySet) verify(incoming historySet) error {
	linked := false
	for id, g := range incoming.games {
		if s.excluded[id] {
			continue
		}
		if old, ok := s.games[id]; ok {
			if !sameGame(old, g) {
				return errConflict
			}
			linked = true
		}
	}
	if !linked {
		return errors.New("no identical self record links this export to the profile")
	}
	return nil
}
