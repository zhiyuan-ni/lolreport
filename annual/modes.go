package annual

import (
	"encoding/json"
	"fmt"
	"sort"
	"strconv"
	"sync"
)

// Names hold the English text first, then the Chinese text, like the catalog.
type names [2]string

// Queue names one queue in the report. Pace selects the thresholds for
// personality and medals, since an average minute differs between maps.
type Queue struct {
	Names names
	Mode  string
	Pace  string
}

type modeEntry struct {
	Key, Label, Pace string
	Names, Short     names
	Queues           map[string]Queue
}

// modeView is one selectable page set. Standings never mix modes, except in
// the combined view at the top level of the report.
type modeView struct {
	Key, Label   string
	Names, Short names
	Rankings     standings
	Builds       map[int]encounter `json:",omitempty"`
}

type modeReference struct {
	modes    []modeEntry
	queues   map[int64]Queue
	excluded map[int64]bool
	custom   map[int64]bool
}

var modeTable = sync.OnceValue(func() modeReference {
	raw, err := assets.ReadFile("assets/modes.json")
	if err != nil {
		panic(err)
	}
	var file struct {
		Excluded     []int64
		CustomQueues []int64
		Modes        []modeEntry
	}
	if err := json.Unmarshal(raw, &file); err != nil {
		panic(fmt.Errorf("invalid embedded mode reference: %w", err))
	}
	ref := modeReference{modes: file.Modes, queues: map[int64]Queue{}, excluded: map[int64]bool{}, custom: map[int64]bool{}}
	for _, id := range file.Excluded {
		ref.excluded[id] = true
	}
	for _, id := range file.CustomQueues {
		ref.custom[id] = true
		ref.excluded[id] = true
	}
	for _, m := range file.Modes {
		for id, q := range m.Queues {
			n, err := strconv.ParseInt(id, 10, 64)
			if err != nil {
				panic(err)
			}
			q.Mode = m.Key
			if q.Pace == "" {
				q.Pace = m.Pace
			}
			ref.queues[n] = q
		}
	}
	return ref
})

// IsCustomQueue also applies to old cache records without lobby metadata.
func IsCustomQueue(id int64) bool { return modeTable().custom[id] }

// QueueOf excludes custom lobbies before the fallback for new queues.
func QueueOf(id int64) (Queue, bool) {
	ref := modeTable()
	if id < 0 || ref.excluded[id] {
		return Queue{}, false
	}
	if q, ok := ref.queues[id]; ok {
		return q, true
	}
	n := strconv.FormatInt(id, 10)
	return Queue{Names: names{"Queue " + n, "队列 " + n}, Mode: "other", Pace: "aram"}, true
}

// ModeOf returns the mode key, or an empty string outside the recap.
func ModeOf(id int64) string {
	q, _ := QueueOf(id)
	return q.Mode
}

// ModeNames lists every mode key with its English name in display order.
func ModeNames() [][2]string {
	var out [][2]string
	for _, m := range modeTable().modes {
		out = append(out, [2]string{m.Key, m.Names[0]})
	}
	return out
}

// modeViews orders modes by the number of games, then by the reference order.
func modeViews(games []match) []modeView {
	lists := map[string][]match{}
	for _, g := range games {
		key := ModeOf(int64(g.Queue))
		lists[key] = append(lists[key], g)
	}
	var out []modeView
	for _, m := range modeTable().modes {
		if list := lists[m.Key]; len(list) > 0 {
			out = append(out, modeView{Key: m.Key, Label: m.Label, Names: m.Names, Short: m.Short,
				Rankings: championStandings(list), Builds: unusualBuilds(list, m.Key)})
		}
	}
	sort.SliceStable(out, func(i, j int) bool { return len(lists[out[i].Key]) > len(lists[out[j].Key]) })
	return out
}

// unusualBuilds counts AP Ashe and AP Shaco on the Howling Abyss. Elsewhere
// an ability power build on them is no curiosity.
func unusualBuilds(games []match, mode string) map[int]encounter {
	if mode != "mayhem" && mode != "aram" {
		return nil
	}
	out := map[int]encounter{22: {}, 35: {}}
	for _, g := range games {
		if ModeOf(int64(g.Queue)) != mode {
			continue
		}
		for id, part := range g.encounters {
			sum, ok := out[id]
			if !ok {
				continue
			}
			sum.Ally += part.Ally
			sum.Enemy += part.Enemy
			sum.Self += part.Self
			sum.AllyAP += part.AllyAP
			sum.EnemyAP += part.EnemyAP
			sum.SelfAP += part.SelfAP
			out[id] = sum
		}
	}
	return out
}
