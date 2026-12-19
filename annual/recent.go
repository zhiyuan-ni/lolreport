package annual

import (
	"errors"
	"io"
	"strconv"
)

// RecentScope contains only the previous best values for the year/mode
// combinations represented in this batch. The report can span New Year.
type RecentScope struct {
	Scan     bool
	Previous map[string]map[string]int64
}

func RecentGroup(year int, queue int64) string {
	return strconv.Itoa(year) + "/" + ModeOf(queue)
}

// BuildRecent uses the same rendering and match filters as the annual reports.
// Its input contains only selected matches, without a social snapshot.
func BuildRecent(dir, region, language string, rows io.Reader, scope RecentScope) (string, error) {
	if (language != "en" && language != "zh") || (region != "EUW1" && region != "EUN1") {
		return "", errors.New("invalid recent report selection")
	}
	games, err := readPlayerRows(rows, 0)
	if err != nil {
		return "", err
	}
	d := recap{Year: games[0].start.Year(), Region: region, Offline: true, Language: language, Games: games, Recent: &scope}
	return d.writeHTML(dir, nil)
}
