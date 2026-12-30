package webapi

import (
	"context"
	"encoding/binary"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/yoda-jm/tabula/pkg/audio"
)

// Live CUE: listening to a channel of the console's card (or a pair: L
// and R) while it is captured, as an engineer checks a source in the
// phones. What is heard is the card's signal as recorded: after the
// headamp, before the console's EQ, dynamics and fader (or the output the
// routing sends to that track: a matrix, the main).
//
// The card is opened once: CUE listens to the capture of the recording
// while one runs, else to a capture that writes nothing (the monitor),
// started on request. A recording starting takes the card from the
// monitor, which starts again once the recording is over.
//
// It is heard two ways, as many listeners at once as wanted:
//   - on this machine's output (the laptop's headphones): a player
//     program, like the local replay's;
//   - in a browser, a phone's too: GET /api/cue/stream sends the samples
//     as raw 16-bit PCM, which the page plays (WebAudio).
//
// Each listener receives a copy of its channels as the stream is read
// (audio.Tap); one that does not keep up loses audio, the recording never
// waits for it.

// cueState has a lock of its own, as audioState does: it may be taken with
// Server.mu held, and nothing of the Server but activity is called with it.
type cueState struct {
	sink func() (io.WriteCloser, error) // tests, before tabula serves: replaces the laptop's player
	// laptopMu is held while the laptop's player is started, replaced or
	// stopped, taken before mu: two choices at once would each start
	// one, and the first would play on with nothing to stop it.
	laptopMu sync.Mutex

	mu  sync.Mutex
	mon *audio.Capture // the monitor: the card captured, nothing written
	// resume: the monitor gave the card to a recording, it starts again
	// once the recording is over
	resume bool
	closed bool // tabula is ending: no monitor any more
	laptop *cueLaptop
	// streams is how many browsers listen now
	streams int
}

// monitor is the capture that writes nothing, nil when it was not started.
func (q *cueState) monitor() *audio.Capture {
	q.mu.Lock()
	defer q.mu.Unlock()
	return q.mon
}

// yield takes the monitor off, for a recording to have its card: it is the
// caller's to stop, and starts again after the recording.
func (q *cueState) yield() *audio.Capture {
	q.mu.Lock()
	defer q.mu.Unlock()
	m := q.mon
	if !running(m) {
		return nil
	}
	q.mon, q.resume = nil, true
	return m
}

// off takes the monitor off for good: it is the caller's to stop.
func (q *cueState) off() *audio.Capture {
	q.mu.Lock()
	defer q.mu.Unlock()
	m := q.mon
	q.mon, q.resume = nil, false
	return m
}

func (q *cueState) listener(n int) {
	q.mu.Lock()
	defer q.mu.Unlock()
	q.streams += n
}

// cueLaptop plays channels on this machine's output.
type cueLaptop struct {
	// change carries a new choice, crossfaded with what plays; nil fades
	// out and stops
	change chan []int
	player *audio.Player
	cancel context.CancelFunc
	done   chan struct{}
	device string

	mu      sync.Mutex
	chans   []int
	playing bool
	err     string
}

// choose asks for other channels (nil: stop), in place of a choice not
// taken yet.
func (l *cueLaptop) choose(chans []int) {
	for {
		select {
		case l.change <- chans:
			return
		default:
			select {
			case <-l.change:
			default:
			}
		}
	}
}

func (l *cueLaptop) channels() []int {
	l.mu.Lock()
	defer l.mu.Unlock()
	return l.chans
}

// Where CUE listens.
const (
	cueRecording = "recording"
	cueMonitor   = "monitor"
)

func (s *Server) cueRoutes(mux *http.ServeMux) {
	mux.HandleFunc("GET /api/cue", s.getCue)
	mux.HandleFunc("POST /api/cue/monitor", s.cueMonitor)
	mux.HandleFunc("PUT /api/cue/laptop", s.cueLaptopPut)
	mux.HandleFunc("GET /api/cue/stream", s.cueStream)
}

// running tells whether a capture is still going.
func running(c *audio.Capture) bool {
	if c == nil {
		return false
	}
	select {
	case <-c.Done():
		return false
	default:
		return true
	}
}

// cueSource is the capture CUE listens to: the recording's while it
// runs, else the monitor's; nil when the card is not captured.
func (s *Server) cueSource() (*audio.Capture, string) {
	if _, c := s.audio.current(); running(c) && c.Status().State != audio.Failed {
		return c, cueRecording
	}
	if m := s.cue.monitor(); running(m) {
		return m, cueMonitor
	}
	return nil, ""
}

type cueLaptopView struct {
	Channels []int  `json:"channels,omitempty"` // what plays (1 channel, or L and R)
	Playing  bool   `json:"playing"`            // the channels reach the player now
	Device   string `json:"device"`             // this machine's output
	Error    string `json:"error,omitempty"`
}

type cueView struct {
	// Source is the capture listened to: "recording", "monitor", or ""
	// when the card is not captured (nothing to hear).
	Source string        `json:"source"`
	Status *audio.Status `json:"status,omitempty"` // of that capture (peaks of its tracks)
	// Monitor: listening without recording is on (waiting while a
	// recording has the card); MonitorError why it stopped.
	Monitor      bool   `json:"monitor"`
	MonitorError string `json:"monitor_error,omitempty"`
	Enabled      bool   `json:"enabled"`         // audio tracks are recorded with the sessions
	Error        string `json:"error,omitempty"` // what is wrong with the audio configuration
	Channels     int    `json:"channels"`        // the card's
	Rate         int    `json:"rate"`
	// Names is what the console's routing sends to each card channel.
	Names     []string      `json:"names,omitempty"`
	Main      [2]int        `json:"main"` // the card channels recording main L and R, 0 if none
	Laptop    cueLaptopView `json:"laptop"`
	Listeners int           `json:"listeners"` // browsers listening now
}

func (s *Server) cueView() cueView {
	cfg, mirror := s.audio.config(), s.mirrorNow()
	c, src := s.cueSource()
	s.cue.mu.Lock()
	v := cueView{Source: src, Monitor: running(s.cue.mon) || s.cue.resume, Enabled: cfg.Enabled,
		Channels: cfg.Channels, Rate: cfg.Rate, Listeners: s.cue.streams}
	if m := s.cue.mon; m != nil && !running(m) {
		v.MonitorError = m.Status().Error
	}
	if l := s.cue.laptop; l != nil {
		l.mu.Lock()
		v.Laptop = cueLaptopView{Channels: l.chans, Playing: l.playing, Error: l.err}
		l.mu.Unlock()
	}
	s.cue.mu.Unlock()
	v.Laptop.Device = listenDevice(cfg.Recorder)
	if c != nil {
		st := c.Status()
		v.Status, v.Channels, v.Rate = &st, st.Channels, st.Rate
	}
	if err := cfg.Validate(); err != nil {
		v.Error = err.Error()
	}
	if mirror != nil {
		v.Names = audio.TrackNames(mirror)
		v.Main[0], v.Main[1] = audio.MainTracks(mirror)
	}
	return v
}

func (s *Server) getCue(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, http.StatusOK, s.cueView())
}

// cueMonitor turns listening without recording on or off: {"on": true}.
// While recording, it says whether the card is captured without recording
// once the recording is over.
func (s *Server) cueMonitor(w http.ResponseWriter, r *http.Request) {
	var body struct {
		On bool `json:"on"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		httpError(w, http.StatusBadRequest, err)
		return
	}
	if body.On {
		if code, err := s.startMonitor(); err != nil {
			httpError(w, code, err)
			return
		}
	} else {
		s.stopMonitor()
	}
	writeJSON(w, http.StatusOK, s.cueView())
}

// startMonitor captures the card without writing, to listen to it.
func (s *Server) startMonitor() (int, error) {
	s.audio.probeMu.Lock() // a recording starting holds it: one opens the card at a time
	defer s.audio.probeMu.Unlock()
	s.cue.mu.Lock()
	busy := ""
	switch {
	case s.cue.closed:
		busy = "tabula is ending"
	case s.act.isRecording():
		// CUE listens to the recording's capture: the monitor waits for it
		s.cue.resume = true
		s.cue.mu.Unlock()
		return 0, nil
	case s.act.inputTested():
		busy = "the audio input is being tested: try again in a few seconds"
	case running(s.cue.mon):
		s.cue.mu.Unlock()
		return 0, nil
	case s.act.isFinishing():
		busy = errEnding.Error()
	}
	s.cue.mu.Unlock()
	if busy != "" {
		return http.StatusConflict, errors.New(busy)
	}
	cfg := s.audio.config()
	if err := cfg.Validate(); err != nil {
		return http.StatusBadRequest, fmt.Errorf("the audio settings: %w", err)
	}
	opt := audio.Options{Log: s.log, Source: s.audio.source, Monitor: true}
	if mirror := s.mirrorNow(); mirror != nil {
		opt.Names = audio.TrackNames(mirror)
	}
	c, err := audio.Start(cfg, "", opt)
	if err != nil {
		msg := "listening: " + err.Error()
		if h := audio.Hint(msg); h != "" {
			msg += ". " + h
		}
		return http.StatusConflict, errors.New(msg)
	}
	s.cue.mu.Lock()
	if s.cue.closed || s.act.isRecording() {
		if !s.cue.closed {
			s.cue.resume = true // a recording started meanwhile: after it
		}
		s.cue.mu.Unlock()
		c.Stop()
		return 0, nil
	}
	s.cue.mon, s.cue.resume = c, false
	s.cue.mu.Unlock()
	s.log.Info("CUE: the card is captured without recording", "device", cfg.Device)
	return 0, nil
}

// stopMonitor stops listening without recording.
func (s *Server) stopMonitor() {
	if m := s.cue.off(); running(m) {
		m.Stop()
		s.log.Info("CUE: the card is no longer captured")
	}
}

// yieldMonitor gives the card to a recording starting: the monitor stops,
// and starts again once the recording is over (resumeMonitor). Called
// with s.audio.probeMu held.
func (s *Server) yieldMonitor() {
	if m := s.cue.yield(); m != nil {
		m.Stop()
		s.log.Info("CUE: the recording takes the card; listening without recording again once it stops")
	}
}

// resumeMonitor starts the monitor again after a recording, if it gave
// the card to it.
func (s *Server) resumeMonitor() {
	s.cue.mu.Lock()
	again := s.cue.resume && !s.cue.closed && !s.act.isRecording()
	s.cue.mu.Unlock()
	if !again {
		return
	}
	if _, err := s.startMonitor(); err != nil {
		s.log.Warn("CUE: listening without recording does not start again", "err", err)
		s.cue.mu.Lock()
		if !s.act.isRecording() { // else it waits for this recording too
			s.cue.resume = false
		}
		s.cue.mu.Unlock()
	}
}

// StopCue ends every CUE: tabula is ending.
func (s *Server) StopCue() {
	s.cue.laptopMu.Lock()
	s.cue.mu.Lock()
	s.cue.closed = true
	l := s.cue.laptop
	s.cue.laptop = nil
	s.cue.mu.Unlock()
	l.stop()
	s.cue.laptopMu.Unlock()
	s.stopMonitor()
}

// parseCueChannels reads "3" (one channel) or "23,24" (L and R).
func parseCueChannels(s string) ([]int, error) {
	var chans []int
	for _, f := range strings.Split(s, ",") {
		if f = strings.TrimSpace(f); f == "" {
			continue
		}
		n, err := strconv.Atoi(f)
		if err != nil || n < 1 {
			return nil, fmt.Errorf("channel %q: a card channel, from 1", f)
		}
		chans = append(chans, n)
	}
	if len(chans) > 2 {
		return nil, errors.New("CUE takes one channel, or two (left and right)")
	}
	return chans, nil
}

// pcm16 rounds a sample to 16 bits.
func pcm16(v int32) uint16 {
	return uint16(int16(min(int64(v)+1<<15, int64(1<<31-1)) >> 16))
}

// cueStream sends the channels ?ch=3 (or ?ch=23,24: left and right) as
// they are captured, as raw signed 16-bit little-endian PCM, interleaved;
// the X-Cue-Rate and X-Cue-Channels headers give the format. It ends when
// the capture does (a recording taking the card from the monitor, or
// over): the page asks again.
func (s *Server) cueStream(w http.ResponseWriter, r *http.Request) {
	chans, err := parseCueChannels(r.URL.Query().Get("ch"))
	if err == nil && len(chans) == 0 {
		err = errors.New("choose a channel: ?ch=3, or ?ch=23,24 for left and right")
	}
	if err != nil {
		httpError(w, http.StatusBadRequest, err)
		return
	}
	flusher, ok := w.(http.Flusher)
	if !ok {
		httpError(w, http.StatusInternalServerError, errors.New("streaming unsupported"))
		return
	}
	c, _ := s.cueSource()
	if c == nil {
		httpError(w, http.StatusConflict, errors.New("the card is not captured: record, or listen without recording"))
		return
	}
	tp, err := c.Tap(chans)
	if err != nil {
		httpError(w, http.StatusConflict, err)
		return
	}
	defer c.Untap(tp)
	s.cue.listener(1)
	defer s.cue.listener(-1)
	h := w.Header()
	h.Set("Content-Type", "application/octet-stream")
	h.Set("Cache-Control", "no-store")
	h.Set("X-Content-Type-Options", "nosniff")
	h.Set("X-Cue-Rate", strconv.Itoa(tp.Rate))
	h.Set("X-Cue-Channels", strconv.Itoa(len(chans)))
	w.WriteHeader(http.StatusOK)
	flusher.Flush()
	var buf []byte
	for {
		select {
		case <-r.Context().Done():
			return
		case b, ok := <-tp.C():
			if !ok {
				return
			}
			buf = buf[:0]
			for _, v := range b {
				buf = binary.LittleEndian.AppendUint16(buf, pcm16(v))
			}
			if _, err := w.Write(buf); err != nil {
				return
			}
			if len(tp.C()) == 0 { // sent together when late
				flusher.Flush()
			}
		}
	}
}

// cueLaptopPut plays channels on this machine's output:
// {"channels": [3]} or [23, 24] (left and right); [] stops.
func (s *Server) cueLaptopPut(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Channels []int `json:"channels"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		httpError(w, http.StatusBadRequest, err)
		return
	}
	if len(body.Channels) > 2 {
		httpError(w, http.StatusBadRequest, errors.New("CUE takes one channel, or two (left and right)"))
		return
	}
	if code, err := s.playOnLaptop(body.Channels); err != nil {
		httpError(w, code, err)
		return
	}
	writeJSON(w, http.StatusOK, s.cueView())
}

// playOnLaptop plays channels on this machine's output in place of those
// playing; none stops. It returns the HTTP status of an error.
func (s *Server) playOnLaptop(chans []int) (int, error) {
	s.cue.laptopMu.Lock()
	defer s.cue.laptopMu.Unlock()
	cfg := s.audio.config()
	for _, ch := range chans {
		if ch < 1 || ch > cfg.Channels {
			return http.StatusBadRequest, fmt.Errorf("channel %d: the card sends %d", ch, cfg.Channels)
		}
	}
	s.cue.mu.Lock()
	old := s.cue.laptop
	if old != nil && len(chans) > 0 && doneOpen(old.done) {
		// the player goes on: the new channels crossfade with the old ones
		old.mu.Lock()
		old.chans = chans
		old.mu.Unlock()
		old.choose(chans)
		s.cue.mu.Unlock()
		return 0, nil
	}
	s.cue.laptop = nil
	closed, sink := s.cue.closed, s.cue.sink
	s.cue.mu.Unlock()
	old.stop()
	if len(chans) > 0 && !closed {
		cfg.PlayTo, cfg.PlayCommand = listenDevice(cfg.Recorder), ""
		pl, err := audio.StartPlayer(cfg, 2, cfg.Rate, sink, s.log)
		if err != nil {
			return http.StatusConflict, fmt.Errorf("playing on this machine: %w", err)
		}
		ctx, cancel := context.WithCancel(context.Background())
		l := &cueLaptop{chans: chans, change: make(chan []int, 1), player: pl, cancel: cancel, done: make(chan struct{}), device: cfg.PlayTo}
		s.cue.mu.Lock()
		s.cue.laptop = l
		s.cue.mu.Unlock()
		go s.playLaptop(ctx, l, pl)
	}
	return 0, nil
}

// doneOpen tells whether a done channel is still open.
func doneOpen(done chan struct{}) bool {
	select {
	case <-done:
		return false
	default:
		return true
	}
}

// stop fades the laptop's CUE out and waits for its player to be gone.
func (l *cueLaptop) stop() {
	if l == nil {
		return
	}
	l.choose(nil)
	select {
	case <-l.done:
	case <-time.After(300 * time.Millisecond): // nothing flowing to fade, or the player stuck
	}
	l.cancel()
	l.player.Close() // a write to it returns
	<-l.done
}

// cueFade is how many frames a channel fades in over (40 ms at 48 kHz);
// what played fades out over the block before it.
const cueFade = 1920

// fade scales the frames of b (k samples each) by a gain going from g0
// (frame 0) to g1 (frame frames), then held.
func fade(b []int32, k int, g0, g1 float64, frames int) {
	n := len(b) / k
	for i := range n {
		g := g1
		if i < frames {
			g = g0 + (g1-g0)*float64(i)/float64(frames)
		}
		if g == 1 {
			continue
		}
		for j := range k {
			b[i*k+j] = int32(float64(b[i*k+j]) * g)
		}
	}
}

// cueRetry is how often the laptop's CUE looks for a capture to listen to.
var cueRetry = 300 * time.Millisecond

// playLaptop feeds the player with the channels of whichever capture runs
// (the monitor, then a recording, then the monitor again…) until stopped.
// A change of channels fades what plays out over a block, then the new
// channels in: no click.
func (s *Server) playLaptop(ctx context.Context, l *cueLaptop, pl *audio.Player) {
	defer close(l.done)
	defer pl.Close()
	set := func(playing bool, err string) {
		l.mu.Lock()
		l.playing, l.err = playing, err
		l.mu.Unlock()
	}
	var out []byte
	chans := l.channels()
	faded := 0 // frames of the fade in played
outer:
	for ctx.Err() == nil {
		c, _ := s.cueSource()
		var tp *audio.Tap
		if c != nil {
			tp, _ = c.Tap(chans)
		}
		if tp == nil {
			set(false, "")
			select {
			case <-ctx.Done():
			case <-pl.Done():
				set(false, "playing on this machine: "+errString(pl.Err()))
				return
			case nc := <-l.change:
				if nc == nil {
					return
				}
				chans = nc
			case <-time.After(cueRetry):
			}
			faded = 0
			continue
		}
		set(true, "")
		var next []int
		changing := false
	feed:
		for {
			select {
			case <-ctx.Done():
				break feed
			case <-pl.Done():
				c.Untap(tp)
				set(false, "playing on this machine: "+errString(pl.Err()))
				return
			case nc := <-l.change:
				next, changing = nc, true
			case b, ok := <-tp.C():
				if !ok {
					faded = 0
					break feed
				}
				k := len(tp.Channels)
				if faded < cueFade { // fading in
					n := len(b) / k
					fade(b, k, float64(faded)/cueFade, min(1, float64(faded+n)/cueFade), n)
					faded += n
				}
				if changing { // fading out over this block
					fade(b, k, 1, 0, len(b)/k)
				}
				out = stereo32(out[:0], b, k)
				if _, err := pl.Write(out); err != nil {
					if ctx.Err() == nil {
						set(false, "playing on this machine: "+err.Error())
					}
					c.Untap(tp)
					return
				}
				if changing {
					c.Untap(tp)
					if next == nil {
						return
					}
					chans, faded = next, 0
					continue outer
				}
			}
		}
		c.Untap(tp)
	}
}

// stereo32 writes samples of one channel (heard in both ears) or two (left
// and right) as stereo s32le frames.
func stereo32(out []byte, b []int32, channels int) []byte {
	if channels == 1 {
		for _, v := range b {
			out = binary.LittleEndian.AppendUint32(out, uint32(v))
			out = binary.LittleEndian.AppendUint32(out, uint32(v))
		}
		return out
	}
	for _, v := range b {
		out = binary.LittleEndian.AppendUint32(out, uint32(v))
	}
	return out
}

func errString(err error) string {
	if err == nil {
		return "it stopped"
	}
	return err.Error()
}
