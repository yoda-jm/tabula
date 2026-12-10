// Package emu emulates an X32/M32 console on the network: it answers the
// console's OSC protocol from a state store and pushes changes to the
// clients registered with /xremote.
package emu

import (
	"context"
	"errors"
	"io"
	"log/slog"
	"net"
	"strings"
	"sync"
	"sync/atomic"
	"time"
	"unicode"

	"github.com/yoda-jm/tabula/pkg/osc"
	"github.com/yoda-jm/tabula/pkg/schema"
	"github.com/yoda-jm/tabula/pkg/state"
)

// xremoteLease is how long a client keeps receiving changes after /xremote.
const xremoteLease = 10 * time.Second

// clientIdle is how long a client is remembered after its last request,
// once it holds no subscription or /xremote lease.
const clientIdle = 60 * time.Second

// Config describes the emulated console.
type Config struct {
	Model         schema.Model // reported by /info and /xinfo, e.g. "M32C"
	Name          string       // network name, reported by /xinfo
	Firmware      string       // console version, e.g. "4.06"
	ServerVersion string       // OSC server version, e.g. "V2.07"
	Traffic       int          // packets kept for the debug page
	UnhandledLog  io.Writer    // optional JSON lines log of unhandled requests
	Logger        *slog.Logger
	// Inputs, if set, gives the levels of the input strips (0-31 the
	// channels, 32-39 the aux inputs; 1.0 = 0 dBFS) in place of the
	// synthetic signal, once per meter frame: a local replay feeds the
	// recorded tracks. A strip whose source is off stays silent.
	Inputs func() [40]float64
	// Feedback makes buses ring, for trying a ring-out (feedback.go).
	Feedback []Feedback
	// MeasureMic, 1-32, is a channel hearing the PA through a room while
	// the oscillator plays pink noise into the main L/R (room.go).
	MeasureMic int
}

// Client is a remote peer seen by the emulator.
type Client struct {
	Addr         string    `json:"addr"`
	FirstSeen    time.Time `json:"first_seen"`
	LastSeen     time.Time `json:"last_seen"`
	Requests     int       `json:"requests"`
	XremoteUntil time.Time `json:"xremote_until"`
	Info         string    `json:"info,omitempty"` // how the client identified itself, if it did

	udp     *net.UDPAddr
	localIP string
}

// Server is the emulated console.
type Server struct {
	cfg     Config
	store   *state.Store
	log     *slog.Logger
	started time.Time

	conn atomic.Pointer[net.UDPConn]

	// mu guards the clients. Code holding it may take the subscriptions'
	// lock, never the other way round.
	mu      sync.Mutex
	clients map[string]*Client
	swept   time.Time // when idle clients were last forgotten

	Unhandled *Unhandleds
	traffic   *traffic
	subs      subscriptions
	lib       *library
	derived   derived

	undoMu sync.Mutex
	undo   []string // scene lines saved by /-action/undopt

	usb usbStick
}

func New(cfg Config, st *state.Store) *Server {
	if cfg.Logger == nil {
		cfg.Logger = slog.Default()
	}
	if cfg.Name == "" {
		cfg.Name = "tabula-emu"
	}
	if cfg.Firmware == "" {
		cfg.Firmware = "4.06"
	}
	if cfg.ServerVersion == "" {
		cfg.ServerVersion = "V2.07"
	}
	if cfg.Traffic == 0 {
		cfg.Traffic = 1000
	}
	s := &Server{
		cfg: cfg, store: st, log: cfg.Logger, started: time.Now(),
		clients:   map[string]*Client{},
		Unhandled: newUnhandleds(cfg.Logger, cfg.UnhandledLog),
		traffic:   newTraffic(cfg.Traffic),
		lib:       newLibrary(),
	}
	s.derived.kick = make(chan struct{}, 1)
	s.usb.tick = time.Second
	// The network name is a preference: /xinfo and /status report it.
	st.Set("/-prefs/name", osc.String(cfg.Name), "config")
	st.Subscribe(s.broadcast)
	st.Subscribe(s.watchDerived)
	return s
}

// name is the console's network name (/-prefs/name).
func (s *Server) name() string {
	v, _, err := s.store.Get("/-prefs/name")
	if err != nil || v.Str == "" {
		return s.cfg.Name
	}
	return v.Str
}

func (s *Server) Config() Config         { return s.cfg }
func (s *Server) Store() *state.Store    { return s.store }
func (s *Server) Started() time.Time     { return s.started }
func (s *Server) Traffic(n int) []Packet { return s.traffic.latest(n) }

// Subscriptions returns the active meter and data subscriptions.
func (s *Server) Subscriptions() []Subscription { return s.subs.view() }

// Clients returns the peers seen so far, most recent first.
func (s *Server) Clients() []Client {
	s.mu.Lock()
	defer s.mu.Unlock()
	out := make([]Client, 0, len(s.clients))
	for _, c := range s.clients {
		out = append(out, *c)
	}
	for i := 1; i < len(out); i++ {
		for j := i; j > 0 && newer(out[j], out[j-1]); j-- {
			out[j], out[j-1] = out[j-1], out[j]
		}
	}
	return out
}

// newer orders the clients for Clients: the last seen first, then by
// address (a coarse clock gives several clients the same time).
func newer(a, b Client) bool {
	if !a.LastSeen.Equal(b.LastSeen) {
		return a.LastSeen.After(b.LastSeen)
	}
	return a.Addr < b.Addr
}

// ListenAndServe serves on addr (e.g. ":10023") until ctx is done.
func (s *Server) ListenAndServe(ctx context.Context, addr string) error {
	// Editors find consoles with IPv4 broadcasts, which Linux does not
	// deliver to dual-stack sockets: listen on IPv4 unless told otherwise.
	network := "udp"
	if host, _, err := net.SplitHostPort(addr); err == nil && (host == "" || net.ParseIP(host).To4() != nil) {
		network = "udp4"
	}
	ua, err := net.ResolveUDPAddr(network, addr)
	if err != nil {
		return err
	}
	conn, err := net.ListenUDP(network, ua)
	if err != nil {
		return err
	}
	return s.Serve(ctx, conn)
}

// Addr returns the local address once serving.
func (s *Server) Addr() net.Addr {
	if c := s.conn.Load(); c != nil {
		return c.LocalAddr()
	}
	return nil
}

func (s *Server) Serve(ctx context.Context, conn *net.UDPConn) error {
	s.conn.Store(conn)
	s.log.Info("console emulator listening", "addr", conn.LocalAddr().String(), "model", s.cfg.Model, "name", s.cfg.Name)
	go func() {
		<-ctx.Done()
		conn.Close()
	}()
	// Computed status values are right before the first request.
	s.deriveSolo("")
	s.deriveInserts()
	s.deriveHeadamps()
	go s.runSubscriptions(ctx)
	go s.runDerived(ctx)
	go s.runUSB(ctx)
	buf := make([]byte, 65536)
	for {
		n, from, err := conn.ReadFromUDP(buf)
		if err != nil {
			if ctx.Err() != nil || errors.Is(err, net.ErrClosed) {
				return nil
			}
			return err
		}
		s.handle(buf[:n], from)
	}
}

func (s *Server) client(from *net.UDPAddr) *Client {
	key := from.String()
	now := time.Now()
	s.mu.Lock()
	defer s.mu.Unlock()
	c := s.clients[key]
	if c == nil {
		s.forgetIdleLocked(now)
		c = &Client{Addr: key, FirstSeen: now, udp: from}
		s.clients[key] = c
		s.log.Info("new client", "client", key)
	}
	c.LastSeen = now
	c.Requests++
	return c
}

// forgetIdleLocked forgets the clients idle for clientIdle that hold no
// subscription or /xremote lease, so that the map does not grow with every
// address and port ever seen. A new client calls it, at most once a second;
// s.mu is held. Requests are handled one at a time, so no subscription can
// start for a client between the check and its removal.
func (s *Server) forgetIdleLocked(now time.Time) {
	if now.Sub(s.swept) < time.Second {
		return
	}
	s.swept = now
	live := s.subs.clients(now)
	for key, c := range s.clients {
		if now.Sub(c.LastSeen) > clientIdle && !c.XremoteUntil.After(now) && !live[c] {
			delete(s.clients, key)
			s.log.Debug("client forgotten", "client", key)
		}
	}
}

func (s *Server) handle(pkt []byte, from *net.UDPAddr) {
	c := s.client(from)
	m, err := osc.Parse(pkt)
	if err != nil {
		s.traffic.add(Packet{Time: time.Now(), In: true, Client: c.Addr, Text: "<malformed> " + err.Error()})
		s.Unhandled.Record(osc.Message{Address: "<malformed>"}, c.Addr, ReasonMalformed, err.Error())
		return
	}
	s.traffic.add(Packet{Time: time.Now(), In: true, Client: c.Addr, Text: m.String()})
	s.dispatch(m, c)
}

func (s *Server) send(c *Client, m osc.Message) {
	if s.sendQuiet(c, m) {
		s.traffic.add(Packet{Time: time.Now(), Client: c.Addr, Text: m.String()})
	}
}

// sendQuiet sends without recording the packet in the traffic log (meters
// and subscription updates would flood it).
func (s *Server) sendQuiet(c *Client, m osc.Message) bool {
	if _, err := s.conn.Load().WriteToUDP(m.Bytes(), c.udp); err != nil {
		s.log.Warn("send failed", "client", c.Addr, "err", err)
		return false
	}
	return true
}

func strArg(m osc.Message) (string, bool) {
	if len(m.Args) == 1 && m.Args[0].Tag == 's' {
		return m.Args[0].Str, true
	}
	return "", false
}

func (s *Server) dispatch(m osc.Message, c *Client) {
	origin := "udp " + c.Addr
	switch m.Address {
	case "/info":
		s.send(c, osc.NewMessage("/info", osc.String(s.cfg.ServerVersion), osc.String("osc-server"),
			osc.String(string(s.cfg.Model)), osc.String(s.cfg.Firmware)))
		return
	case "/xinfo":
		s.send(c, osc.NewMessage("/xinfo", osc.String(s.localIP(c)), osc.String(s.name()),
			osc.String(string(s.cfg.Model)), osc.String(s.cfg.Firmware)))
		return
	case "/status":
		s.send(c, osc.NewMessage("/status", osc.String("active"), osc.String(s.localIP(c)), osc.String(s.name())))
		return
	case "/xremote":
		s.mu.Lock()
		c.XremoteUntil = time.Now().Add(xremoteLease)
		s.mu.Unlock()
		return
	case "/node":
		path, ok := strArg(m)
		if !ok {
			s.Unhandled.Record(m, c.Addr, ReasonRejected, "expects one string")
			return
		}
		s.node(m, c, path)
		return
	case "/":
		text, ok := strArg(m)
		if !ok {
			s.Unhandled.Record(m, c.Addr, ReasonRejected, "expects one string")
			return
		}
		changes, err := s.applyText(text, origin)
		if err != nil {
			s.Unhandled.Record(m, c.Addr, ReasonRejected, err.Error())
		} else if path, _ := schema.SplitLine(strings.TrimLeft(text, " /")); isCommand("/" + path) {
			if v, l, err := s.store.Get("/" + path); err == nil {
				s.command(l.Addr, v, origin)
			}
		} else {
			s.link(changes)
			s.keepFlags(changes)
		}
		s.send(c, m) // the console echoes "/" commands
		return
	case "/meters", "/subscribe", "/formatsubscribe", "/batchsubscribe":
		start := map[string]func(osc.Message, *Client) error{
			"/meters": s.meters, "/subscribe": s.subscribe,
			"/formatsubscribe": s.formatSubscribe, "/batchsubscribe": s.batchSubscribe,
		}[m.Address]
		if err := start(m, c); err != nil {
			s.Unhandled.Record(m, c.Addr, ReasonRejected, err.Error())
		}
		return
	case "/renew", "/unsubscribe":
		name, _ := strArg(m)
		if len(m.Args) > 0 && name == "" {
			s.Unhandled.Record(m, c.Addr, ReasonRejected, "expects an optional string")
			return
		}
		if m.Address == "/renew" {
			s.subs.renew(c, name, time.Now())
		} else {
			s.subs.remove(c, name)
		}
		return
	case "/showdump":
		s.showdump(c)
		return
	case "/load", "/save", "/copy", "/delete", "/rename", "/add":
		s.library(m, c)
		return
	}

	if l := s.store.Schema().Leaf(m.Address); l != nil {
		if s.store.TypeOf(l) == nil {
			s.Unhandled.Record(m, c.Addr, ReasonUnimplemented, "parameters of an unknown effect type")
			return
		}
		switch len(m.Args) {
		case 0:
			v, _, _ := s.store.Get(l.Addr)
			s.send(c, osc.NewMessage(l.Addr, v))
		case 1:
			changed, err := s.store.Set(l.Addr, m.Args[0], origin)
			v, _, _ := s.store.Get(l.Addr)
			switch {
			case err != nil:
				s.Unhandled.Record(m, c.Addr, ReasonRejected, err.Error())
			case isCommand(l.Addr):
				s.command(l.Addr, v, origin)
			case changed:
				ch := []state.Change{{Leaf: l, Value: v, Origin: origin}}
				s.link(ch)
				s.keepFlags(ch)
			}
		default:
			s.Unhandled.Record(m, c.Addr, ReasonRejected, "one value expected")
		}
		return
	}
	if n := s.store.Schema().Node(m.Address); n != nil && len(m.Args) > 0 {
		// Multiple type tags on a node address set its leading fields; the
		// console only accepts ints and floats here.
		for _, a := range m.Args {
			if a.Tag != 'i' && a.Tag != 'f' {
				s.Unhandled.Record(m, c.Addr, ReasonRejected, "node sets take ints and floats only")
				return
			}
		}
		if changes, err := s.store.SetNode(n, m.Args, origin); err != nil {
			s.Unhandled.Record(m, c.Addr, ReasonRejected, err.Error())
		} else {
			s.link(changes)
			s.keepFlags(changes)
		}
		return
	}
	s.Unhandled.Record(m, c.Addr, ReasonUnknown, "")
}

// applyText applies the text of a "/" command. Node text is one line:
// M32-Edit ends it with the line feed of /node replies, but a line feed
// inside it would add a line to the scene files written later, and the
// console's text has no other control characters.
func (s *Server) applyText(text, origin string) ([]state.Change, error) {
	if strings.ContainsFunc(strings.TrimRight(text, "\r\n"), unicode.IsControl) {
		return nil, errors.New("control characters in node text")
	}
	return s.store.ApplyText(text, origin)
}

// node answers /node: a node line, or one parameter as text, "\n"-terminated,
// sent under the address "node" (without a slash, as the console does).
func (s *Server) node(m osc.Message, c *Client, path string) {
	sch := s.store.Schema()
	var line string
	if l := sch.Leaf(path); l != nil {
		line = s.store.LeafLine(l)
	} else if n := sch.Resolve(path); n != nil {
		line = s.store.NodeLine(n)
	} else {
		s.Unhandled.Record(m, c.Addr, ReasonUnknown, "/node "+path)
		return
	}
	s.send(c, osc.NewMessage("node", osc.String(line+"\n")))
}

// broadcast pushes changes to the /xremote clients other than their origin.
func (s *Server) broadcast(changes []state.Change) {
	if s.conn.Load() == nil {
		return
	}
	now := time.Now()
	s.mu.Lock()
	var targets []*Client
	for _, c := range s.clients {
		if c.XremoteUntil.After(now) {
			targets = append(targets, c)
		}
	}
	s.mu.Unlock()
	for _, c := range targets {
		origin := "udp " + c.Addr
		for _, ch := range changes {
			if ch.Origin == origin {
				continue
			}
			s.send(c, osc.NewMessage(ch.Leaf.Addr, ch.Value))
		}
	}
}

// localIP is the address of this host as seen from the client.
func (s *Server) localIP(c *Client) string {
	s.mu.Lock()
	ip := c.localIP
	s.mu.Unlock()
	if ip != "" {
		return ip
	}
	ip = "127.0.0.1"
	if conn, err := net.DialUDP("udp", nil, c.udp); err == nil {
		ip = conn.LocalAddr().(*net.UDPAddr).IP.String()
		conn.Close()
	}
	if la, ok := s.conn.Load().LocalAddr().(*net.UDPAddr); ok && !la.IP.IsUnspecified() && la.IP != nil {
		ip = la.IP.String()
	}
	ip = strings.TrimPrefix(ip, "::ffff:")
	s.mu.Lock()
	c.localIP = ip
	s.mu.Unlock()
	return ip
}
