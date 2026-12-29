package webapi

import (
	"errors"
	"net/http"
	"path/filepath"
	"strings"

	"github.com/yoda-jm/tabula/pkg/schema"
	"github.com/yoda-jm/tabula/pkg/state"
)

// What loading a scene file would change: the file is applied to a copy of
// the mirror, and what no longer reads the same is told. Nothing is sent to
// the console. See docs/API.md, "Scene files".

// sceneChange is one parameter a scene file would change, its values
// written as the console does.
type sceneChange struct {
	Addr   string `json:"addr"`            // a node's path when its parameters are not modelled
	Label  string `json:"label,omitempty"` // an effect parameter's name
	Unit   string `json:"unit,omitempty"`
	Before string `json:"before"`
	After  string `json:"after"`
}

type sceneChanges struct {
	File    string        `json:"file"`
	Lines   int           `json:"lines"` // the lines a load would send
	Changes []sceneChange `json:"changes"`
	Skipped []string      `json:"skipped,omitempty"`
}

// planScene sorts the lines of a scene file for the console mirrored: what
// a load sends, in the file's order (effect parameters follow the effect
// types set before them), and what it skips. after holds the console's
// values once they are sent.
func planScene(mirror *state.Store, lines []string) (send, skipped []string, after *state.Store) {
	after = mirror.Clone()
	for _, line := range lines {
		// a scene file holds scene settings: a line of anything else (the
		// console's preferences, a command) is not sent, and no backup
		// would put it back
		path, _ := schema.SplitLine(strings.TrimLeft(line, " "))
		if n := mirror.Schema().Node(path); n != nil && !n.InScene {
			skipped = append(skipped, line)
			continue
		}
		if _, err := after.ApplyText(line, "check"); err != nil {
			skipped = append(skipped, line)
			continue
		}
		send = append(send, line)
	}
	return send, skipped, after
}

// diffScene lists the scene parameters that do not read the same in both
// stores, in scene order. Values are compared as text: a scene file rounds,
// and two fader positions that both read -7.2 are no change to tell. An
// effect replaced by another is one change, not 64 more for its parameters.
func diffScene(before, after *state.Store) []sceneChange {
	out := []sceneChange{}
	for _, n := range before.Schema().Nodes {
		if !n.InScene || before.NodeLine(n) == after.NodeLine(n) {
			continue
		}
		if n.Variant != nil {
			sel := before.Schema().Leaf(n.Variant.Selector)
			if before.LeafLine(sel) != after.LeafLine(sel) {
				continue
			}
		}
		fields, ok := before.Fields(n)
		if !ok {
			_, b := splitLine(before.NodeLine(n))
			_, a := splitLine(after.NodeLine(n))
			out = append(out, sceneChange{Addr: n.Path, Before: b, After: a})
			continue
		}
		bv, av := before.Values(n), after.Values(n)
		for i, f := range fields {
			b, a := strings.TrimSpace(f.Type.Format(bv[i])), strings.TrimSpace(f.Type.Format(av[i]))
			if b == a {
				continue
			}
			if _, ok := f.Type.(schema.Str); ok {
				b, a = bv[i].Str, av[i].Str
			}
			c := sceneChange{Addr: n.Path + "/" + n.Fields[i].Name, Label: f.Label, Before: b, After: a}
			if num, ok := f.Type.(schema.Num); ok {
				c.Unit = num.Unit
			}
			out = append(out, c)
		}
	}
	return out
}

// sceneFileChanges tells what loading a scene file would change on the
// console as it is now. It only reads: no armed writes needed.
func (s *Server) sceneFileChanges(w http.ResponseWriter, r *http.Request) {
	p, ok := s.sceneFilePath(w, r)
	if !ok {
		return
	}
	lines, ok := readSceneLines(w, p)
	if !ok {
		return
	}
	s.mu.Lock()
	mirror, connecting := s.mirror, s.connecting
	s.mu.Unlock()
	if mirror == nil || connecting {
		httpError(w, http.StatusConflict, errors.New("not connected (or still syncing)"))
		return
	}
	before := mirror.Clone() // the console goes on changing meanwhile
	send, skipped, after := planScene(before, lines)
	writeJSON(w, http.StatusOK, sceneChanges{File: filepath.Base(p), Lines: len(send), Changes: diffScene(before, after), Skipped: skipped})
}
