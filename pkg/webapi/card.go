package webapi

import (
	"context"
	"io"
	"slices"
	"sync"
	"time"

	"github.com/yoda-jm/tabula/pkg/audio"
	"github.com/yoda-jm/tabula/pkg/session"
)

// audioState is the audio of the recordings: the configuration, and the
// capture of the recording that runs. It has a lock of its own, held for
// the few lines of the methods below; it may be taken with Server.mu held,
// and nothing of the Server is called with it.
type audioState struct {
	// set before tabula serves, by the tests
	source  func() (io.ReadCloser, error)        // replaces the recorder
	devices func(context.Context) []audio.Device // replaces audio.ListDevices

	// probeMu is held while the card is opened: by the probe of the cards
	// (audio.ProbeChannels), a recording, a test or the monitor starting. One
	// of them could find the card busy otherwise. It is taken before
	// Server.mu, and before mu.
	probeMu sync.Mutex

	mu   sync.Mutex
	cfg  audio.Config
	file string // where changes are saved; "" keeps them in memory

	rec     *session.Recorder // the recording cap belongs to; nil when none runs
	cap     *audio.Capture    // running with it; nil without audio
	last    *audio.Status     // the capture of the last recording, once over (or why it could not start)
	saved   string            // capture state last written to meta.json
	savedAt time.Time
	// problems of the device of the running capture (audio.CheckDevice),
	// shown as warnings of its status
	problems []string
	// restarting: the capture of the recording is being started again (restartAudio)
	restarting bool
	// ending is closed once the last recording stopped has its files
	// finished: until then its capture may hold the card, so a recording
	// or a test starting waits for it
	ending chan struct{}
}

func (a *audioState) config() audio.Config {
	a.mu.Lock()
	defer a.mu.Unlock()
	return a.cfg.Normalized()
}

// setConfig changes the configuration, and returns it with the file to
// save it in.
func (a *audioState) setConfig(change func(*audio.Config)) (audio.Config, string) {
	a.mu.Lock()
	defer a.mu.Unlock()
	change(&a.cfg)
	return a.cfg, a.file
}

// attach makes c, or the status of the capture that could not start, the
// audio of a recording that runs (neither without audio).
func (a *audioState) attach(rec *session.Recorder, c *audio.Capture, failed *audio.Status) {
	a.mu.Lock()
	defer a.mu.Unlock()
	a.rec = rec
	a.useLocked(c, failed)
}

func (a *audioState) useLocked(c *audio.Capture, failed *audio.Status) {
	a.cap, a.last, a.saved, a.problems = c, failed, "", nil
	if c != nil {
		a.saved, a.savedAt = audio.Starting, time.Now()
	}
}

// detach takes the capture off the recording that ends. done is closed by
// the caller once the recording is finished; prev is that of the recording
// before it, nil if none.
func (a *audioState) detach(done chan struct{}) (c *audio.Capture, prev chan struct{}) {
	a.mu.Lock()
	defer a.mu.Unlock()
	c, prev = a.cap, a.ending
	a.rec, a.cap, a.ending = nil, nil, done
	return c, prev
}

// setLast keeps the final status of a capture, nil without audio.
func (a *audioState) setLast(st *audio.Status) {
	if st == nil {
		return
	}
	a.mu.Lock()
	defer a.mu.Unlock()
	a.last = st
}

// lastEnding is closed once the last recording stopped is finished; nil if
// none was.
func (a *audioState) lastEnding() chan struct{} {
	a.mu.Lock()
	defer a.mu.Unlock()
	return a.ending
}

// current is the recording that runs and its capture, nil if none.
func (a *audioState) current() (*session.Recorder, *audio.Capture) {
	a.mu.Lock()
	defer a.mu.Unlock()
	return a.rec, a.cap
}

// holdsCard tells whether the recording's capture has the card: one that
// failed holds none.
func (a *audioState) holdsCard() bool {
	_, c := a.current()
	return c != nil && c.Status().State != audio.Failed
}

// status is the status of the capture running, or of the last one; nil
// without audio.
func (a *audioState) status() *audio.Status {
	a.mu.Lock()
	defer a.mu.Unlock()
	if a.cap == nil {
		return a.last
	}
	st := a.cap.Status()
	if len(a.problems) > 0 {
		st.Warnings = append(slices.Clone(a.problems), st.Warnings...)
	}
	return &st
}

// setProblems keeps what is wrong with the device of c, while it runs.
func (a *audioState) setProblems(c *audio.Capture, problems []string) {
	a.mu.Lock()
	defer a.mu.Unlock()
	if a.cap == c {
		a.problems = problems
	}
}

// toSave is the status of rec's capture when it is to be written in
// meta.json: its state changed, or 30 seconds went by. nil otherwise.
func (a *audioState) toSave(rec *session.Recorder) *audio.Status {
	a.mu.Lock()
	defer a.mu.Unlock()
	if a.cap == nil || a.rec != rec {
		return nil
	}
	st := a.cap.Status()
	if st.State == a.saved && time.Since(a.savedAt) <= 30*time.Second {
		return nil
	}
	a.saved, a.savedAt = st.State, time.Now()
	return &st
}

// beginRestart takes old, over, off the recording for another capture to
// be started; false when the recording or its capture changed meanwhile.
// endRestart follows.
func (a *audioState) beginRestart(rec *session.Recorder, old *audio.Capture) bool {
	a.mu.Lock()
	defer a.mu.Unlock()
	if a.rec != rec || a.cap != old || a.restarting {
		return false
	}
	a.cap, a.restarting = nil, true
	return true
}

// endRestart makes c, or the failed status, the audio of the recording;
// false when the recording stopped meanwhile: c is then the caller's to stop.
func (a *audioState) endRestart(rec *session.Recorder, c *audio.Capture, failed *audio.Status) bool {
	a.mu.Lock()
	defer a.mu.Unlock()
	a.restarting = false
	if a.rec != rec {
		return false
	}
	a.useLocked(c, failed)
	return true
}
