package webapi

import (
	"errors"
	"fmt"
	"math"
	"net/http"
	"slices"
	"sync"
	"time"

	"github.com/yoda-jm/tabula/pkg/console"
	"github.com/yoda-jm/tabula/pkg/osc"
	"github.com/yoda-jm/tabula/pkg/schema"
	"github.com/yoda-jm/tabula/pkg/state"
)

// Undo: the engineer's last changes made from tabula (a fader, a field, a
// strip copied to others) are undone newest first, each step putting back
// the values it overwrote. The console's own changes, the musicians' and
// what a recall or a scene file load changed are not steps: the backups
// before a load put those back (scenebackup.go).
//
// Redo does an undone step again, last undone first, until the next change
// made from tabula. Both follow one rule: a step whose values are no longer
// as it left them is dropped, so that nobody else's change is taken away.

// undoSteps is how many steps are kept.
const undoSteps = 50

// undoMerge: writes to one parameter closer than this are one step (a fader drag).
const undoMerge = 3 * time.Second

type undoStep struct {
	what   string
	redo   string // what Redo tells, set once undone
	at     time.Time
	before []string // node text putting back what the step overwrote
	after  []string // the same lines as the step wrote them
	now    []string // the same lines as the step (or its undo) left them: changed since, it is not undone (or redone)
	addr   string   // a step of one parameter: its address, to merge the next writes
	last   time.Time
}

type undoState struct {
	stepping sync.Mutex // held while an undo or a redo is sent; taken before mu

	mu     sync.Mutex
	mirror *state.Store // the steps belong to one connection
	steps  []*undoStep
	undone []*undoStep // what Redo does again, the last one first
}

// undoView is what GET /api/undo and the "undo" events tell.
type undoView struct {
	Count     int       `json:"count"`
	What      string    `json:"what,omitempty"` // the step Undo undoes
	At        time.Time `json:"at,omitzero"`
	RedoCount int       `json:"redo_count"`
	Redo      string    `json:"redo,omitempty"` // the step Redo does again
}

func (u *undoState) viewLocked() undoView {
	v := undoView{Count: len(u.steps), RedoCount: len(u.undone)}
	if n := len(u.steps); n > 0 {
		v.What, v.At = u.steps[n-1].what, u.steps[n-1].at
	}
	if n := len(u.undone); n > 0 {
		v.Redo = u.undone[n-1].redo
	}
	return v
}

// forLocked forgets the steps of another connection.
func (u *undoState) forLocked(mirror *state.Store) {
	if u.mirror != mirror {
		u.mirror, u.steps, u.undone = mirror, nil, nil
	}
}

// newStep is a step just written: before are the lines it overwrote.
func newStep(mirror *state.Store, what string, before []string) *undoStep {
	after := linesNow(mirror, before)
	return &undoStep{what: what, at: time.Now(), before: before, after: after, now: slices.Clone(after)}
}

// push adds a step, or merges a write into the last step when it writes
// the same parameter soon after; it reports whether what Undo and Redo tell
// changed. A new change leaves nothing to redo.
func (u *undoState) push(mirror *state.Store, st *undoStep) bool {
	u.mu.Lock()
	defer u.mu.Unlock()
	u.forLocked(mirror)
	redo := len(u.undone) > 0
	u.undone = nil
	if n := len(u.steps); n > 0 && st.addr != "" {
		if top := u.steps[n-1]; top.addr == st.addr && st.at.Sub(top.last) < undoMerge {
			top.last, top.after, top.now = st.at, st.after, st.now
			return redo
		}
	}
	st.last = st.at
	u.steps = append(u.steps, st)
	if len(u.steps) > undoSteps {
		u.steps = u.steps[len(u.steps)-undoSteps:]
	}
	return true
}

// noteWrite records a write of the engineer's: prev is the parameter's
// line before it ("/ch/12/mix/fader -10.0").
func (s *Server) noteWrite(mirror *state.Store, addr, prev string) {
	l := mirror.Schema().Leaf(addr)
	if l == nil || mirror.LeafLine(l) == prev {
		return
	}
	_, was := splitLine(prev)
	st := newStep(mirror, fmt.Sprintf("%s (was %s)", addr, was), []string{prev})
	st.addr = addr
	if s.undo.push(mirror, st) {
		s.publishUndo()
	}
}

// noteReadback follows the console's own rounding: a value tabula wrote that
// the console reads back one position away (it rounds the text of a "/"
// command its own way) is still the step's, not someone else's change.
func (u *undoState) noteReadback(mirror *state.Store, ch []state.Change) {
	u.mu.Lock()
	defer u.mu.Unlock()
	if u.mirror != mirror {
		return
	}
	for _, c := range ch {
		if c.Origin != console.OriginReadback {
			continue
		}
		for _, steps := range [][]*undoStep{u.steps, u.undone} {
			for _, st := range steps {
				for i, line := range st.now {
					st.now[i] = roundedAs(mirror, line, c)
				}
			}
		}
	}
}

// roundedAs returns line with c's value when it holds that parameter one
// position away, else line as it is.
func roundedAs(mirror *state.Store, line string, c state.Change) string {
	path, rest := splitLine(line)
	n, i := c.Leaf.Node, c.Leaf.Index
	if path != c.Leaf.Addr && path != n.Path {
		return line
	}
	fs, ok := mirror.Fields(n)
	if !ok {
		return line
	}
	num, ok := fs[i].Type.(schema.Num)
	if !ok || num.Steps < 2 {
		return line
	}
	near := func(v osc.Arg) bool {
		return math.Abs(float64(v.Float)-float64(c.Value.Float))*float64(num.Steps-1) < 1.5
	}
	if path == c.Leaf.Addr {
		if v, err := num.Parse(rest); err == nil && near(v) {
			return path + " " + num.Format(c.Value)
		}
		return line
	}
	vals, err := schema.ParseFields(path, fs, schema.Tokenize(rest))
	if err != nil || len(vals) != len(fs) || !near(vals[i]) {
		return line
	}
	vals[i] = c.Value
	return schema.FormatFields(path, fs, vals)
}

// linesNow returns the lines as the mirror holds them now: the node or the
// parameter each one starts with.
func linesNow(mirror *state.Store, lines []string) []string {
	out := make([]string, len(lines))
	for i, line := range lines {
		path, _ := splitLine(line)
		if n := mirror.Schema().Node(path); n != nil {
			out[i] = mirror.NodeLine(n)
		} else if l := mirror.Schema().Leaf(path); l != nil {
			out[i] = mirror.LeafLine(l)
		}
	}
	return out
}

// changedSince tells the first line of the step that is no longer as the
// step, or its undo, left it (the console, a musician or a recall changed it), "" when
// none.
func (st *undoStep) changedSince(mirror *state.Store) string {
	for i, now := range linesNow(mirror, st.before) {
		if now != st.now[i] {
			return now
		}
	}
	return ""
}

// splitLine cuts node text into its address and its values.
func splitLine(line string) (addr, rest string) {
	for i := 0; i < len(line); i++ {
		if line[i] == ' ' {
			j := i
			for j < len(line) && line[j] == ' ' {
				j++
			}
			return line[:i], line[j:]
		}
	}
	return line, ""
}

func (s *Server) publishUndo() {
	s.undo.mu.Lock()
	v := s.undo.viewLocked()
	s.undo.mu.Unlock()
	s.hub.publishEngineers("undo", v)
}

func (s *Server) getUndo(w http.ResponseWriter, r *http.Request) {
	s.mu.Lock()
	mirror := s.mirror
	s.mu.Unlock()
	s.undo.mu.Lock()
	s.undo.forLocked(mirror)
	v := s.undo.viewLocked()
	s.undo.mu.Unlock()
	writeJSON(w, http.StatusOK, v)
}

// postUndo undoes the newest step: the lines it overwrote are sent to the console.
func (s *Server) postUndo(w http.ResponseWriter, r *http.Request) { s.stepBack(w, r, false) }

// postRedo does the last undone step again: the lines it wrote are sent to the console.
func (s *Server) postRedo(w http.ResponseWriter, r *http.Request) { s.stepBack(w, r, true) }

// stepBack undoes the newest step, or with redo does the last undone one
// again, and hands the step over to the other of the two.
func (s *Server) stepBack(w http.ResponseWriter, r *http.Request, redo bool) {
	verb, done, from, to := "undo", "undone", &s.undo.steps, &s.undo.undone
	if redo {
		verb, done, from, to = "redo", "redone", to, from
	}
	s.mu.Lock()
	c, mirror := s.client, s.mirror
	s.mu.Unlock()
	if c == nil || mirror == nil {
		httpError(w, http.StatusConflict, errors.New("not connected"))
		return
	}
	if !c.Status().Armed {
		httpError(w, http.StatusForbidden, console.ErrReadOnly)
		return
	}
	s.undo.stepping.Lock() // one at a time: two clicks keep their order
	defer s.undo.stepping.Unlock()
	s.undo.mu.Lock()
	n := len(*from)
	if s.undo.mirror != mirror || n == 0 {
		s.undo.mu.Unlock()
		httpError(w, http.StatusConflict, fmt.Errorf("nothing to %s", verb))
		return
	}
	st := (*from)[n-1]
	*from = (*from)[:n-1]
	now := st.changedSince(mirror)
	s.undo.mu.Unlock()
	what, lines := st.what, st.before
	if redo {
		what, lines = st.redo, st.after
	}
	// changed since by someone else: writing the step's value would take
	// their change away too. The step is dropped; the other ones stay.
	if now != "" {
		if st.addr != "" { // one parameter: its value alone
			_, now = splitLine(now)
		}
		s.log.Info(verb+": not "+done+", changed since", "step", what, "now", now)
		s.publishUndo()
		httpError(w, http.StatusConflict, fmt.Errorf("not %s: %s has changed since (now %s)", done, what, now))
		return
	}
	// put gives the step to one of the lists, unless tabula has connected again since
	put := func(list *[]*undoStep) {
		s.undo.mu.Lock()
		if s.undo.mirror == mirror {
			*list = append(*list, st)
		}
		s.undo.mu.Unlock()
		s.publishUndo()
	}
	for i, line := range lines {
		if err := c.ApplyText(line); err != nil {
			if i == 0 { // nothing changed: the step stays
				put(from)
			} else {
				s.publishUndo()
			}
			httpError(w, http.StatusBadGateway, fmt.Errorf("%s %s: %w", verb, what, err))
			return
		}
	}
	s.log.Info(verb, "step", what, "lines", len(lines))
	st.now = linesNow(mirror, lines)
	st.last = time.Time{} // a write after this is a step of its own
	st.redo = st.what
	if st.addr != "" { // where Redo goes, not where the value was
		_, to := splitLine(st.after[0])
		st.redo = fmt.Sprintf("%s (to %s)", st.addr, to)
	}
	put(to)
	s.getUndo(w, r)
}
