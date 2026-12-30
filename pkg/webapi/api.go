// Package webapi is the HTTP API of the tabula client: connection
// management, the parameter schema, the mirrored console state, writes, and
// a Server-Sent Events stream of changes.
package webapi

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"math"
	"net/http"
	"strings"
	"sync"
	"time"

	"github.com/yoda-jm/tabula/pkg/console"
	"github.com/yoda-jm/tabula/pkg/osc"
	"github.com/yoda-jm/tabula/pkg/schema"
	"github.com/yoda-jm/tabula/pkg/state"
)

// Server holds at most one console connection, shared by every browser.
//
// Its parts have locks of their own, taken in this order when two are:
// local.switchMu (going from one console to another), audio.probeMu (the
// card being opened), mu (the console connected, and the rest here), then
// those of record, local, cue and audio, then act's, which calls nothing.
type Server struct {
	log    *slog.Logger
	model  schema.Model
	schema *schema.Schema

	mu         sync.Mutex
	client     *console.Client
	mirror     *state.Store
	cancel     context.CancelFunc
	connecting bool
	lastErr    string
	cancelSub  func()
	addr       string    // the console asked for, to go back to after a local replay
	local      localSlot // the local replay open (local.go)
	act        activity  // what is running, and keeps something else from starting (activity.go)

	hub hub

	schemaOnce sync.Once
	schemaJSON []byte

	sessionsDir  string
	record       recordState // the recording and the replay to the console (recordstate.go)
	recordOnSync bool

	acc           access
	listenAddr    string
	httpsPort     int          // https.go; 0 without HTTPS
	loginMu       sync.Mutex   // one password check at a time (password.go)
	limiter       loginLimiter // password.go
	digitsMu      sync.Mutex   // one try at a time (devices.go)
	digitsLimiter loginLimiter // apart from the passwords'

	allowedHosts []string // origin.go
	mdns         mdnsName // mdns.go

	lib   libraryState    // library.go
	audio audioState      // audio.go
	sc    soundcheckState // soundcheck.go
	cue   cueState        // cue.go

	scenesDir string         // scenefiles.go
	scenes    sceneLoadState // scenefiles.go
	backupErr string         // scenebackup.go
	undo      undoState      // undo.go
	setlist   setlistState   // setlist.go
	patchlist patchlistState // patchlist.go
	check     checkState     // check.go
	usb       usbState       // usb.go
	home      homeState      // takehome.go
	cmp       compressState  // compress.go

	version string    // about.go
	logFile string    // about.go
	started time.Time // about.go
}

// defaultScenesDir is the scenes folder until SetScenesDir (tests keep it out of the source tree).
var defaultScenesDir = "scenes"

func New(log *slog.Logger) *Server {
	s := &Server{log: log, model: "M32C", schema: schema.Build("M32C"), sessionsDir: "sessions", scenesDir: defaultScenesDir, version: "dev", started: time.Now()}
	s.hub.init()
	s.acc.init()
	return s
}

// Handler returns the API routes (mounted under /api/) and serves ui for
// everything else. Every API request is checked against the caller's role
// (see access.go).
func (s *Server) Handler(ui http.Handler) http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /api/status", s.getStatus)
	mux.HandleFunc("GET /api/about", s.getAbout)
	mux.HandleFunc("GET /api/discover", s.discover)
	mux.HandleFunc("POST /api/connect", s.connect)
	mux.HandleFunc("POST /api/disconnect", s.disconnect)
	mux.HandleFunc("POST /api/arm", s.arm)
	mux.HandleFunc("GET /api/schema", s.getSchema)
	mux.HandleFunc("GET /api/state", s.getState)
	mux.HandleFunc("POST /api/set", s.set)
	mux.HandleFunc("GET /api/events", s.events)
	mux.HandleFunc("GET /api/record", s.getRecord)
	mux.HandleFunc("POST /api/record/start", s.recordStart)
	mux.HandleFunc("POST /api/record/stop", s.recordStop)
	mux.HandleFunc("POST /api/record/mark", s.recordMark)
	mux.HandleFunc("POST /api/record/usb", s.setUSBBackup)
	mux.HandleFunc("GET /api/sessions", s.listSessions)
	mux.HandleFunc("GET /api/sessions/{name}", s.getSession)
	mux.HandleFunc("DELETE /api/sessions/{name}", s.deleteSession)
	mux.HandleFunc("POST /api/replay/start", s.replayStart)
	mux.HandleFunc("POST /api/replay/stop", s.replayStop)
	mux.HandleFunc("GET /api/check", s.getCheck)
	mux.HandleFunc("GET /api/undo", s.getUndo)
	mux.HandleFunc("POST /api/undo", s.postUndo)
	mux.HandleFunc("POST /api/redo", s.postRedo)
	mux.HandleFunc("POST /api/strips/copy", s.copyStrips)
	s.accessRoutes(mux)
	s.libraryRoutes(mux)
	s.sceneFileRoutes(mux)
	s.setlistRoutes(mux)
	s.localRoutes(mux)
	s.cueRoutes(mux)
	s.compressRoutes(mux)
	s.patchlistRoutes(mux)
	s.usbRoutes(mux)
	s.audioRoutes(mux)
	s.homeRoutes(mux)
	mux.Handle("/", ui)
	return s.protect(gzipJSON(s.guard(mux)))
}

// Connect connects to a console and starts syncing it (also used by
// -console). A console that does not answer is asked again until it does,
// or until another address is chosen: a laptop started before the console
// or its Wi-Fi still connects (and records with -record). Connecting again
// replaces a connection being made (an address mistyped).
func (s *Server) Connect(addr string) error {
	s.leaveConsole(func(*localState) { // the local replay ends too
		s.mu.Lock()
		s.addr = addr
		s.mu.Unlock()
		s.connectTo(addr)
	})
	return nil
}

// connectTo connects to the console at addr: a console, or the session
// console of a local replay (writes armed there: nothing real moves).
func (s *Server) connectTo(addr string) {
	s.mu.Lock()
	s.closeLocked()
	s.connecting, s.lastErr = true, ""
	ctx, cancel := context.WithCancel(context.Background())
	s.cancel = cancel
	s.mu.Unlock()
	s.publishStatus()

	go func() {
		mirror := state.New(schema.Build(s.model))
		c := s.dial(ctx, addr, mirror)
		if c == nil {
			return // disconnected, or connecting elsewhere
		}
		s.mu.Lock()
		if ctx.Err() != nil {
			s.mu.Unlock()
			c.Close()
			return
		}
		s.client, s.mirror, s.lastErr = c, mirror, ""
		if l := s.local.now(); l != nil && l.addr == addr {
			c.Arm(true)
		}
		s.mu.Unlock()
		s.publishStatus()

		last := time.Time{}
		c.Sync(ctx, func(done, total int) {
			if time.Since(last) > 200*time.Millisecond || done == total {
				last = time.Now()
				s.publishStatus()
			}
		})
		unsub := mirror.Subscribe(func(ch []state.Change) {
			s.undo.noteReadback(mirror, ch)
			s.publishChanges(ch)
		})
		s.mu.Lock()
		if ctx.Err() != nil || s.client != c { // disconnected while syncing
			s.mu.Unlock()
			unsub()
			return
		}
		s.connecting, s.cancelSub = false, unsub
		s.mu.Unlock()
		s.publishStatus()
		s.hub.publish("resync", json.RawMessage(`{}`))
		s.mu.Lock()
		auto, rec := s.recordOnSync, s.record.current()
		s.mu.Unlock()
		switch {
		case rec != nil: // started without the console (the audio alone)
			s.joinConsole(rec)
		case auto:
			if err := s.StartRecording("started with -record"); err != nil {
				s.log.Error("recording", "err", err)
			}
			s.publishRecord()
		}
		go s.runMeters(ctx, c)
		go s.reportLink(ctx, c)
		c.OnStatus(s.publishStatus)
		c.OnStatus(func() { s.markLink(c) })
		c.OnReconnect(func() {
			s.publishStatus()
			s.hub.publish("resync", json.RawMessage(`{}`))
			select { // subscribe the wanted meters again
			case s.hub.meterKick <- struct{}{}:
			default:
			}
		})
		c.Run(ctx)
	}()
}

// dial asks the console at addr until it answers (every second, then up to
// every 10 s), saying why in the status meanwhile; nil once ctx is done.
func (s *Server) dial(ctx context.Context, addr string, mirror *state.Store) *console.Client {
	for wait := time.Second; ; wait = min(2*wait, dialRetryMax) {
		dctx, dcancel := context.WithTimeout(ctx, 5*time.Second)
		c, err := console.Dial(dctx, addr, mirror, s.log)
		dcancel()
		if err == nil {
			return c
		}
		if ctx.Err() != nil {
			return nil
		}
		s.mu.Lock()
		s.lastErr = fmt.Sprintf("%v (asking again every %v)", err, wait)
		s.mu.Unlock()
		s.publishStatus()
		select {
		case <-ctx.Done():
			return nil
		case <-time.After(wait):
		}
	}
}

// dialRetryMax is the longest wait between two tries to reach a console.
var dialRetryMax = 10 * time.Second

// RecordOnSync starts a recording as soon as a console is connected and synced.
func (s *Server) RecordOnSync(on bool) {
	s.mu.Lock()
	s.recordOnSync = on
	s.mu.Unlock()
}

// mirrorNow is the mirror of the console connected, nil if none.
func (s *Server) mirrorNow() *state.Store {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.mirror
}

func (s *Server) closeLocked() {
	s.endRecordingLocked()
	s.record.stopReplay()
	if s.cancel != nil {
		s.cancel()
		s.cancel = nil
	}
	if s.cancelSub != nil {
		s.cancelSub()
		s.cancelSub = nil
	}
	if s.client != nil {
		s.client.Close()
		s.client, s.mirror = nil, nil
	}
	s.connecting = false
}

// statusView is what /api/status returns.
type statusView struct {
	Connected  bool            `json:"connected"`
	Connecting bool            `json:"connecting"`
	Error      string          `json:"error,omitempty"`
	Console    *console.Status `json:"console,omitempty"`
	Local      *localView      `json:"local,omitempty"` // a local replay is open: the console is the session's
	Version    string          `json:"version"`         // tabula's (a page open across an update sees it change)
}

func (s *Server) status() statusView {
	var local *localView
	if l := s.local.now(); l != nil {
		local = l.view()
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	v := statusView{Local: local, Connecting: s.connecting, Error: s.lastErr, Version: s.version}
	if s.client != nil {
		st := s.client.Status()
		v.Console = &st
		v.Connected = st.Connected && !s.connecting
	}
	return v
}

func (s *Server) publishStatus() { s.hub.publish("status", s.status()) }

func (s *Server) getStatus(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, http.StatusOK, s.status())
}

func (s *Server) discover(w http.ResponseWriter, r *http.Request) {
	found, err := console.Discover(r.Context(), 1500*time.Millisecond)
	if err != nil {
		httpError(w, http.StatusInternalServerError, err)
		return
	}
	if found == nil {
		found = []console.Info{}
	}
	writeJSON(w, http.StatusOK, found)
}

func (s *Server) connect(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Addr string `json:"addr"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil || strings.TrimSpace(req.Addr) == "" {
		httpError(w, http.StatusBadRequest, errors.New(`expects {"addr": "host[:port]"}`))
		return
	}
	if err := s.Connect(strings.TrimSpace(req.Addr)); err != nil {
		httpError(w, http.StatusConflict, err)
		return
	}
	writeJSON(w, http.StatusAccepted, s.status())
}

func (s *Server) disconnect(w http.ResponseWriter, r *http.Request) {
	s.leaveConsole(func(*localState) {
		s.mu.Lock()
		s.addr = ""
		s.closeLocked()
		s.mu.Unlock()
	})
	s.publishStatus()
	writeJSON(w, http.StatusOK, s.status())
}

func (s *Server) arm(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Armed bool `json:"armed"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		httpError(w, http.StatusBadRequest, errors.New(`expects {"armed": true|false}`))
		return
	}
	s.mu.Lock()
	c := s.client
	s.mu.Unlock()
	if c == nil {
		httpError(w, http.StatusConflict, errors.New("not connected"))
		return
	}
	// a scene file being loaded is sent to its end first (scenefiles.go)
	if s.disarmAfterLoad(!req.Armed) && !req.Armed && c.Status().Armed {
		writeJSON(w, http.StatusAccepted, s.status())
		return
	}
	c.Arm(req.Armed)
	s.publishStatus()
	writeJSON(w, http.StatusOK, s.status())
}

// typeView describes a parameter type for the GUI.
type typeView struct {
	Kind     string   `json:"kind"` // enum, int, bitmap, string, lin, log, level, raw, unused
	Describe string   `json:"describe"`
	Names    []string `json:"names,omitempty"` // enum
	Min      *float64 `json:"min,omitempty"`
	Max      *float64 `json:"max,omitempty"`
	Steps    int      `json:"steps,omitempty"` // floats: number of known values (0 = continuous)
	Bits     int      `json:"bits,omitempty"`
	Unit     string   `json:"unit,omitempty"`
}

func ptr(v float64) *float64 { return &v }

func describeType(t schema.Type) typeView {
	v := typeView{Describe: t.Describe()}
	switch t := t.(type) {
	case schema.Enum:
		v.Kind, v.Names = "enum", t.Names
	case schema.Int:
		v.Kind, v.Min, v.Max = "int", ptr(float64(t.Min)), ptr(float64(t.Max))
	case schema.Bitmap:
		v.Kind, v.Bits = "bitmap", t.Bits
	case schema.Str:
		v.Kind = "string"
		if t.Max > 0 {
			v.Max = ptr(float64(t.Max))
		}
	case schema.Num:
		v.Steps, v.Unit = t.Steps, t.Unit
		switch sc := t.Scale.(type) {
		case schema.Linf:
			v.Kind, v.Min, v.Max = "lin", ptr(sc.Min), ptr(sc.Max)
		case schema.Logf:
			v.Kind, v.Min, v.Max = "log", ptr(sc.Min), ptr(sc.Max)
		case schema.Level:
			v.Kind = "level"
		}
	case schema.Unused:
		v.Kind = "unused"
	default:
		v.Kind = "raw"
	}
	return v
}

// fieldView is a field of a node; Type indexes the schema's type table
// (/api/schema), or is inlined as TypeInfo for variant nodes (/api/state).
type fieldView struct {
	Name     string    `json:"name"`
	Label    string    `json:"label,omitempty"`
	Type     int       `json:"type"`
	TypeInfo *typeView `json:"type_info,omitempty"`
}

type nodeView struct {
	Path    string      `json:"path"`
	Scene   bool        `json:"scene"`
	Variant string      `json:"variant,omitempty"` // selector address
	Fields  []fieldView `json:"fields"`
}

type schemaView struct {
	Model schema.Model `json:"model"`
	Types []typeView   `json:"types"`
	Nodes []nodeView   `json:"nodes"`
}

func buildSchemaView(sch *schema.Schema) schemaView {
	sv := schemaView{Model: sch.Model}
	index := map[string]int{}
	for _, n := range sch.Nodes {
		nv := nodeView{Path: n.Path, Scene: n.InScene}
		if n.Variant != nil {
			nv.Variant = n.Variant.Selector
		}
		for _, f := range n.Fields {
			tv := describeType(f.Type)
			key, _ := json.Marshal(tv)
			i, ok := index[string(key)]
			if !ok {
				i = len(sv.Types)
				index[string(key)] = i
				sv.Types = append(sv.Types, tv)
			}
			nv.Fields = append(nv.Fields, fieldView{Name: f.Name, Label: f.Label, Type: i})
		}
		sv.Nodes = append(sv.Nodes, nv)
	}
	return sv
}

// getSchema returns every node with its static fields. Variant nodes
// (effect parameters) get their current fields from /api/state.
func (s *Server) getSchema(w http.ResponseWriter, r *http.Request) {
	s.schemaOnce.Do(func() { s.schemaJSON, _ = json.Marshal(buildSchemaView(s.schema)) })
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "max-age=3600")
	w.Write(s.schemaJSON)
}

// valueView is one parameter value: its node text and its raw value
// (normalized float, int index or string).
type valueView struct {
	Addr  string `json:"addr"`
	Text  string `json:"text"`
	Value any    `json:"value"`
}

func argValue(a osc.Arg) any {
	switch a.Tag {
	case 'i':
		return a.Int
	case 'f':
		f := float64(a.Float)
		if math.IsNaN(f) || math.IsInf(f, 0) {
			return 0
		}
		return f
	case 's':
		return a.Str
	}
	return nil
}

type stateNode struct {
	Path   string      `json:"path"`
	Line   string      `json:"line"`
	Fields []fieldView `json:"fields,omitempty"` // only for variant nodes
	Values []valueView `json:"values"`
	Text   bool        `json:"text,omitempty"` // kept as text: not modelled
}

// getState returns the mirrored values of the nodes under ?prefix= (all
// nodes without a prefix).
func (s *Server) getState(w http.ResponseWriter, r *http.Request) {
	s.mu.Lock()
	mirror := s.mirror
	s.mu.Unlock()
	if mirror == nil {
		httpError(w, http.StatusConflict, errors.New("not connected"))
		return
	}
	prefix := r.URL.Query().Get("prefix")
	out := []stateNode{}
	for _, n := range mirror.Schema().Nodes {
		if prefix != "" && !strings.HasPrefix(n.Path, prefix) {
			continue
		}
		sn := stateNode{Path: n.Path, Line: mirror.NodeLine(n)}
		fs, ok := mirror.Fields(n)
		if !ok {
			sn.Text = true
			out = append(out, sn)
			continue
		}
		if n.Variant != nil {
			for _, f := range fs {
				tv := describeType(f.Type)
				sn.Fields = append(sn.Fields, fieldView{Name: f.Name, Label: f.Label, Type: -1, TypeInfo: &tv})
			}
		}
		vals := mirror.Values(n)
		for i, f := range fs {
			sn.Values = append(sn.Values, valueView{n.Path + "/" + f.Name, f.Type.Format(vals[i]), argValue(vals[i])})
		}
		out = append(out, sn)
	}
	writeJSON(w, http.StatusOK, out)
}

// set writes one parameter: {"addr": "...", "text": "-3.0"} or
// {"addr": "...", "value": 0.75 | 3 | "name"} (floats normalized to [0, 1]).
// A musician only writes their own mix, armed or not, when the engineer
// lets musicians change their mix.
func (s *Server) set(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Addr  string          `json:"addr"`
		Text  *string         `json:"text"`
		Value json.RawMessage `json:"value"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil || req.Addr == "" {
		httpError(w, http.StatusBadRequest, errors.New(`expects {"addr": ..., "text"|"value": ...}`))
		return
	}
	s.mu.Lock()
	c := s.client
	s.mu.Unlock()
	if c == nil {
		httpError(w, http.StatusConflict, errors.New("not connected"))
		return
	}
	who := callerFrom(r)
	unarmed := false
	if who.Role != RoleEngineer {
		switch {
		case who.Grant == nil || who.Role != RoleMusician:
			httpError(w, http.StatusForbidden, errors.New("this access cannot change anything"))
			return
		case !s.acc.snapshot().MusiciansCanWrite:
			httpError(w, http.StatusForbidden, errors.New("the engineer has not let musicians change their mix"))
			return
		case !musicianMay(req.Addr, mixBuses(c.Mirror(), who.Grant.Bus)):
			httpError(w, http.StatusForbidden, errors.New("your access only changes your own mix"))
			return
		}
		unarmed = true
	}
	var arg osc.Arg
	var err error
	switch {
	case req.Text != nil:
		arg, err = c.ParseText(req.Addr, *req.Text)
	case len(req.Value) > 0:
		arg, err = decodeValue(c.Mirror(), req.Addr, req.Value)
	default:
		err = errors.New(`"text" or "value" is required`)
	}
	if err == nil && c.Status().Armed {
		if what := actionBackup(c.Mirror(), req.Addr, arg); what != "" {
			s.backupBefore(what)
		}
	}
	prev := ""
	if l := c.Mirror().Schema().Leaf(req.Addr); l != nil && err == nil && who.Role == RoleEngineer {
		prev = c.Mirror().LeafLine(l)
	}
	if err == nil {
		err = c.SetAs(req.Addr, arg, who.origin(), unarmed)
	}
	if err == nil && prev != "" {
		s.noteWrite(c.Mirror(), req.Addr, prev) // undo.go
	}
	switch {
	case errors.Is(err, console.ErrReadOnly):
		httpError(w, http.StatusForbidden, err)
	case errors.Is(err, console.ErrLost):
		httpError(w, http.StatusConflict, err)
	case err != nil:
		httpError(w, http.StatusBadRequest, err)
	default:
		w.WriteHeader(http.StatusNoContent)
	}
}

// decodeValue turns a JSON value into the OSC argument the parameter takes.
func decodeValue(mirror *state.Store, addr string, raw json.RawMessage) (osc.Arg, error) {
	l := mirror.Schema().Leaf(addr)
	if l == nil {
		return osc.Arg{}, fmt.Errorf("unknown parameter %s", addr)
	}
	t := mirror.TypeOf(l)
	if t == nil {
		return osc.Arg{}, fmt.Errorf("%s: %w", addr, state.ErrNotModelled)
	}
	var v any
	if err := json.Unmarshal(raw, &v); err != nil {
		return osc.Arg{}, err
	}
	switch x := v.(type) {
	case string:
		return osc.String(x), nil
	case float64:
		if t.Tag() == 'f' {
			return osc.Float(float32(x)), nil
		}
		return osc.Int(int32(math.Round(x))), nil
	case bool:
		// a switch, not a level: true on a fader would be +10 dB
		if t.Tag() != 'i' {
			return osc.Arg{}, fmt.Errorf("%s: true or false is not a value of %s", addr, t.Describe())
		}
		if x {
			return osc.Int(1), nil
		}
		return osc.Int(0), nil
	}
	return osc.Arg{}, fmt.Errorf("unsupported value %s", raw)
}

func (s *Server) publishChanges(ch []state.Change) {
	s.mu.Lock()
	mirror := s.mirror
	s.mu.Unlock()
	if mirror == nil {
		return
	}
	type changeView struct {
		valueView
		Origin string `json:"origin"`
	}
	format := func(c state.Change) string {
		if t := mirror.TypeOf(c.Leaf); t != nil {
			return t.Format(c.Value)
		}
		return ""
	}
	out := make([]changeView, 0, len(ch))
	for _, c := range ch {
		out = append(out, changeView{valueView{c.Leaf.Addr, format(c), argValue(c.Value)}, c.Origin})
	}
	s.logReadback(ch, format)
	s.hub.publish("change", out)
}

func writeJSON(w http.ResponseWriter, code int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(code)
	json.NewEncoder(w).Encode(v)
}

func httpError(w http.ResponseWriter, code int, err error) {
	writeJSON(w, code, map[string]string{"error": err.Error()})
}
