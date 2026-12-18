package webapi

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/yoda-jm/tabula/pkg/console"
	"github.com/yoda-jm/tabula/pkg/osc"
	"github.com/yoda-jm/tabula/pkg/schema"
)

// The console's library: scenes, snippets and presets. Their listings are
// mirrored nodes (/-show/showfile/scene/NNN, …/snippet/NNN, /-libs/ch/NNN…),
// read with /api/state like any other; POST /api/library sends a command
// (save, load, copy, delete, rename) and, once the console has answered,
// reads again what it changed: the listing, or what a recall loaded.

// libraryState is the reading back of the last recall: a new recall cancels
// it, so quick recalls (stepping through snippets) do not pile up and an
// older one never applies values after a newer one.
type libraryState struct {
	mu     sync.Mutex
	cancel context.CancelFunc
}

func (l *libraryState) start(d time.Duration) (context.Context, context.CancelFunc) {
	l.mu.Lock()
	defer l.mu.Unlock()
	if l.cancel != nil {
		l.cancel()
	}
	ctx, cancel := context.WithTimeout(context.Background(), d)
	l.cancel = cancel
	return ctx, cancel
}

func (s *Server) libraryRoutes(mux *http.ServeMux) {
	mux.HandleFunc("POST /api/library", s.library)
	mux.HandleFunc("POST /api/library/init", s.libraryInit)
}

// initTargets are what the console's Initialize erases: the action it is
// asked with, and the nodes read again afterwards (the console does not
// send what an initialize changed).
var initTargets = map[string]struct {
	action string
	backup string // what the scene file backup made first says, "" for none
	match  func(*schema.Node) bool
}{
	// the mix: every scene parameter back to its default
	"console": {"/-action/initall", "initializing the console", func(n *schema.Node) bool {
		return n.InScene || n.Path == "/-insert" || n.Path == "/-show/prepos" || strings.HasPrefix(n.Path, "/-ha/")
	}},
	// the presets: channel, effect, routing, AES50
	"library": {"/-action/initlib", "", func(n *schema.Node) bool { return strings.HasPrefix(n.Path, "/-libs/") }},
	// the show: cues, scenes, snippets
	"show": {"/-action/initshow", "", func(n *schema.Node) bool { return strings.HasPrefix(n.Path, "/-show/") }},
}

// libraryInit runs one of the console's three Initialize commands:
// {"what": "console" | "library" | "show"}. Writes must be armed. The
// console's settings are saved as a scene file first when they are what
// goes ("console"); what it changed is read again in the background.
func (s *Server) libraryInit(w http.ResponseWriter, r *http.Request) {
	var req struct {
		What string `json:"what"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		httpError(w, http.StatusBadRequest, errors.New(`expects {"what": "console" | "library" | "show"}`))
		return
	}
	t, ok := initTargets[req.What]
	if !ok {
		httpError(w, http.StatusBadRequest, fmt.Errorf("unknown %q: console, library or show", req.What))
		return
	}
	s.mu.Lock()
	c := s.client
	s.mu.Unlock()
	if c == nil {
		httpError(w, http.StatusConflict, errors.New("not connected"))
		return
	}
	st := c.Status()
	switch {
	case !st.Armed:
		httpError(w, http.StatusForbidden, console.ErrReadOnly)
		return
	case !st.Connected:
		httpError(w, http.StatusConflict, console.ErrLost)
		return
	}
	if t.backup != "" {
		s.backupBefore(t.backup)
	}
	if err := c.SetAs(t.action, osc.Int(1), callerFrom(r).origin(), false); err != nil {
		httpError(w, http.StatusBadGateway, err)
		return
	}
	s.log.Info("initialize", "what", req.What)
	// its own read-back, not the recalls' (s.lib): another initialize right
	// after this one must not stop this one's nodes from being read
	ctx, cancel := context.WithTimeout(context.Background(), time.Minute)
	go func() {
		defer cancel()
		// the console takes a moment to initialize: read once it has, and
		// again later for what it was still changing
		for _, wait := range []time.Duration{initSettle, 4 * initSettle} {
			select {
			case <-ctx.Done():
				return
			case <-time.After(wait):
			}
			if err := c.Refresh(ctx, t.match); err != nil && !errors.Is(err, context.Canceled) {
				s.log.Warn("initialize: reading back", "what", req.What, "err", err)
			}
		}
		c.Mirror().Set(t.action, osc.Int(0), console.OriginConsole) // the action is done: not left at 1 in the mirror
	}()
	w.WriteHeader(http.StatusNoContent)
}

// initSettle is how long the console is given to initialize before it is
// read again (tests shorten it).
var initSettle = 500 * time.Millisecond

// libraryRequest is one library command; see docs/API.md, "Library".
type libraryRequest struct {
	Op     string `json:"op"`     // save, load, copy, delete, rename
	Kind   string `json:"kind"`   // scene, snippet, libchan, libfx, librout, libmon
	Index  int    `json:"index"`  // slot 0-99
	Name   string `json:"name"`   // save, rename
	Note   string `json:"note"`   // save scene
	To     *int   `json:"to"`     // copy: destination slot
	Target *int   `json:"target"` // libchan: strip 0-71, libfx: FX slot 0-7, saved from or loaded to
	Scope  *int   `json:"scope"`  // load libchan: bits of what to load, 0-63 (default all)
}

// libListings are the listing nodes of each element type, and the number
// their slot 0 has in the node path (presets count from 1).
var libListings = map[string]struct {
	node  string
	first int
}{
	"scene":   {"/-show/showfile/scene", 0},
	"snippet": {"/-show/showfile/snippet", 0},
	"libchan": {"/-libs/ch", 1},
	"libfx":   {"/-libs/fx", 1},
	"librout": {"/-libs/r", 1},
	"libmon":  {"/-libs/mon", 1},
}

func listingPath(kind string, slot int) string {
	l := libListings[kind]
	return fmt.Sprintf("%s/%03d", l.node, slot+l.first)
}

// stripPath maps a strip index (0-71: channels, aux ins, FX returns, buses,
// matrices, LR, M/C) to its path.
func stripPath(i int) string {
	switch {
	case i < 0:
	case i < 32:
		return fmt.Sprintf("/ch/%02d", i+1)
	case i < 40:
		return fmt.Sprintf("/auxin/%02d", i-31)
	case i < 48:
		return fmt.Sprintf("/fxrtn/%02d", i-39)
	case i < 64:
		return fmt.Sprintf("/bus/%02d", i-47)
	case i < 70:
		return fmt.Sprintf("/mtx/%02d", i-63)
	case i == 70:
		return "/main/st"
	case i == 71:
		return "/main/m"
	}
	return ""
}

func inRange(p *int, lo, hi int) bool { return p != nil && *p >= lo && *p <= hi }

// command checks a request and builds the console command, as in the
// protocol document: "/save ,siss scene 3 name note", "/load ,siii libchan
// 4 11 63"…
func (q libraryRequest) command() (string, []osc.Arg, error) {
	if _, ok := libListings[q.Kind]; !ok {
		return "", nil, fmt.Errorf("unknown kind %q (scene, snippet, libchan, libfx, librout, libmon)", q.Kind)
	}
	if q.Index < 0 || q.Index > 99 {
		return "", nil, errors.New("index must be in [0, 99]")
	}
	args := []osc.Arg{osc.String(q.Kind), osc.Int(int32(q.Index))}
	target := func(what string) error {
		switch {
		case q.Kind == "libchan" && !inRange(q.Target, 0, 71):
			return fmt.Errorf("%s a channel preset needs a target strip in [0, 71]", what)
		case q.Kind == "libfx" && !inRange(q.Target, 0, 7):
			return fmt.Errorf("%s an effect preset needs a target FX slot in [0, 7]", what)
		case q.Kind == "libchan" || q.Kind == "libfx":
			args = append(args, osc.Int(int32(*q.Target)))
		}
		return nil
	}
	name := strings.TrimSpace(q.Name)
	switch q.Op {
	case "save":
		if name == "" {
			return "", nil, errors.New("save needs a name")
		}
		args = append(args, osc.String(name))
		if q.Kind == "scene" {
			args = append(args, osc.String(strings.TrimSpace(q.Note)))
		}
		if err := target("saving"); err != nil {
			return "", nil, err
		}
	case "load":
		if err := target("loading"); err != nil {
			return "", nil, err
		}
		if q.Kind == "libchan" {
			scope := 63
			if q.Scope != nil {
				if !inRange(q.Scope, 0, 63) {
					return "", nil, errors.New("scope must be in [0, 63]")
				}
				scope = *q.Scope
			}
			args = append(args, osc.Int(int32(scope)))
		}
	case "copy":
		if q.Kind == "snippet" {
			return "", nil, errors.New("snippets cannot be copied: load and save them instead")
		}
		if !inRange(q.To, 0, 99) {
			return "", nil, errors.New("copy needs a destination in [0, 99]")
		}
		args = append(args, osc.Int(int32(*q.To)))
	case "delete":
	case "rename":
		if name == "" {
			return "", nil, errors.New("rename needs a name")
		}
		args = append(args, osc.String(name))
	default:
		return "", nil, fmt.Errorf("unknown op %q (save, load, copy, delete, rename)", q.Op)
	}
	return "/" + q.Op, args, nil
}

// changed selects the nodes a successful command changed on the console.
func (q libraryRequest) changed(c *console.Client) func(*schema.Node) bool {
	prefixes := []string{}
	exact := map[string]bool{listingPath(q.Kind, q.Index): true}
	if q.Op == "copy" {
		exact[listingPath(q.Kind, *q.To)] = true
	}
	if q.Op == "load" {
		switch q.Kind {
		case "scene", "snippet":
			exact = map[string]bool{"/-show/prepos": true, "/-insert": true}
			prefixes = []string{"/-ha/"}
			return func(n *schema.Node) bool { return n.InScene || exact[n.Path] || hasPrefix(n.Path, prefixes) }
		case "libchan":
			strip := stripPath(*q.Target)
			prefixes = []string{strip + "/", "/-ha/"}
			exact = map[string]bool{"/-insert": true}
			if strings.HasPrefix(strip, "/ch/") || strings.HasPrefix(strip, "/auxin/") {
				n, _ := strconv.Atoi(strip[strings.LastIndexByte(strip, '/')+1:])
				if strings.HasPrefix(strip, "/auxin/") {
					n += 32
				}
				if v, _, err := c.Mirror().Get(fmt.Sprintf("/-ha/%02d/index", n-1)); err == nil && v.Int >= 0 {
					exact[fmt.Sprintf("/headamp/%03d", v.Int)] = true
				}
			}
		case "libfx":
			prefixes = []string{fmt.Sprintf("/fx/%d", *q.Target+1)}
		case "librout":
			prefixes = []string{"/config/routing", "/config/userrout", "/-ha/"}
			exact = map[string]bool{}
		case "libmon":
			prefixes = []string{"/config/dp48"}
			exact = map[string]bool{}
		}
	}
	return func(n *schema.Node) bool { return exact[n.Path] || hasPrefix(n.Path, prefixes) }
}

func hasPrefix(path string, prefixes []string) bool {
	for _, p := range prefixes {
		if strings.HasPrefix(path, p) {
			return true
		}
	}
	return false
}

// library runs one library command. Listings are read again before the
// answer; what a recall changed is read again in the background (the
// changes come on the event stream).
func (s *Server) library(w http.ResponseWriter, r *http.Request) {
	var req libraryRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		httpError(w, http.StatusBadRequest, errors.New(`expects {"op": ..., "kind": ..., "index": ...}`))
		return
	}
	cmd, args, err := req.command()
	if err != nil {
		httpError(w, http.StatusBadRequest, err)
		return
	}
	s.mu.Lock()
	c := s.client
	s.mu.Unlock()
	if c == nil {
		httpError(w, http.StatusConflict, errors.New("not connected"))
		return
	}
	if what := req.backupWhat(c.Mirror()); what != "" && c.Status().Armed {
		s.backupBefore(what)
	}
	err = c.Library(r.Context(), cmd, args...)
	switch {
	case errors.Is(err, console.ErrReadOnly):
		httpError(w, http.StatusForbidden, err)
		return
	case errors.Is(err, console.ErrRefused):
		httpError(w, http.StatusUnprocessableEntity, err)
		return
	case errors.Is(err, console.ErrTimeout):
		httpError(w, http.StatusGatewayTimeout, err)
		return
	case err != nil:
		httpError(w, http.StatusBadGateway, err)
		return
	}
	match := req.changed(c)
	refresh := func(ctx context.Context) {
		if err := c.Refresh(ctx, match); err != nil && !errors.Is(err, context.Canceled) {
			s.log.Warn("library: reading back", "op", req.Op, "kind", req.Kind, "err", err)
		}
	}
	if req.Op == "load" {
		ctx, cancel := s.lib.start(time.Minute)
		go func() {
			defer cancel()
			refresh(ctx)
		}()
	} else {
		ctx, cancel := context.WithTimeout(r.Context(), 5*time.Second)
		refresh(ctx)
		cancel()
	}
	w.WriteHeader(http.StatusNoContent)
}
