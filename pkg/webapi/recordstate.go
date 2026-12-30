package webapi

import (
	"context"
	"errors"
	"path/filepath"
	"sync"
	"time"

	"github.com/yoda-jm/tabula/pkg/session"
)

// recordState is what the Record page shows: the recording that runs, its
// backup on the console's USB stick, and the replay to the console. It has
// a lock of its own, held for the few lines of the methods below; it may be
// taken with Server.mu held (a recording starts, joins the console and
// ends with it), and nothing of the Server is called with it.
type recordState struct {
	mu       sync.Mutex
	rec      *session.Recorder
	starting chan struct{} // a recording being started, closed once begun
	err      string        // why the last recording or replay went wrong
	backup   usbBackupState

	replayCancel context.CancelFunc // stops the replay; nil when none runs
	replayOf     string
	replayAt     float64
	replayAudio  bool // the tracks play with it (soundcheck.go)
}

// view is the part of the Record page kept here.
func (r *recordState) view() recordView {
	r.mu.Lock()
	rec := r.rec
	v := recordView{Replaying: r.replayCancel != nil, ReplayOf: r.replayOf, ReplayAt: r.replayAt, ReplayAudio: r.replayAudio,
		Error: r.err, USB: r.backup.view}
	r.mu.Unlock()
	if rec != nil {
		m := rec.Meta()
		v.Recording, v.Name, v.Meta, v.NoConsole = true, filepath.Base(rec.Dir()), &m, !rec.Attached()
		if n, since := rec.Backlog(); n > 0 && time.Since(since) > slowDisk {
			v.Waiting = n
		}
	}
	return v
}

// current is the recording that runs, nil if none.
func (r *recordState) current() *session.Recorder {
	r.mu.Lock()
	defer r.mu.Unlock()
	return r.rec
}

// begin tells that a recording is being started, until begun: made and
// settled, or failed. Stopping it waits for that.
func (r *recordState) begin() {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.starting = make(chan struct{})
}

func (r *recordState) begun() {
	r.mu.Lock()
	defer r.mu.Unlock()
	close(r.starting)
	r.starting = nil
}

// runs makes rec the recording that runs.
func (r *recordState) runs(rec *session.Recorder) {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.rec, r.err = rec, ""
}

// waitStart waits for a recording being started to run, or to have failed.
func (r *recordState) waitStart() {
	r.mu.Lock()
	starting := r.starting
	r.mu.Unlock()
	if starting != nil {
		<-starting
	}
}

// take takes the recording off: it is the caller's to end. nil if none runs.
func (r *recordState) take() *session.Recorder {
	r.mu.Lock()
	defer r.mu.Unlock()
	rec := r.rec
	r.rec = nil
	return rec
}

// fail says what goes wrong with rec, while it runs.
func (r *recordState) fail(rec *session.Recorder, msg string) {
	r.mu.Lock()
	defer r.mu.Unlock()
	if r.rec == rec {
		r.err = msg
	}
}

// backupStarts: the backup of rec is being started.
func (r *recordState) backupStarts(rec *session.Recorder) {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.backup = usbBackupState{rec: rec, view: usbBackupView{Starting: true}}
}

// backupStarted keeps how the backup of rec started (sent: the console was
// asked to record); false when rec ended meanwhile.
func (r *recordState) backupStarted(rec *session.Recorder, b session.USBBackup, sent bool) bool {
	r.mu.Lock()
	defer r.mu.Unlock()
	if r.backup.rec != rec {
		return false
	}
	r.backup.view = usbBackupView{File: b.File, Already: b.Already, Error: b.Error}
	r.backup.sent = sent
	return true
}

// backupEnds takes the backup off its recording: sent tells whether the
// console was asked to record, and is to be stopped.
func (r *recordState) backupEnds() (sent bool, file string) {
	r.mu.Lock()
	defer r.mu.Unlock()
	sent, file = r.backup.sent, r.backup.view.File
	r.backup.rec, r.backup.sent, r.backup.view.Starting = nil, false, false
	return sent, file
}

// withoutBackup is the recording that runs when it has no backup, or one
// that failed; nil otherwise.
func (r *recordState) withoutBackup() *session.Recorder {
	r.mu.Lock()
	defer r.mu.Unlock()
	if b := r.backup; r.rec != nil && (b.rec != r.rec || b.view.Error != "" && !b.sent) {
		return r.rec
	}
	return nil
}

// replayStarts: a session is replayed to the console, until replayEnds.
func (r *recordState) replayStarts(name string, from float64, cancel context.CancelFunc) {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.replayCancel, r.replayOf, r.replayAt, r.err = cancel, name, from, ""
}

func (r *recordState) replayEnds(err error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.replayCancel, r.replayOf = nil, ""
	if err != nil && !errors.Is(err, context.Canceled) {
		r.err = err.Error()
	}
}

// replayReaches moves the replay on to t; back too, when exact.
func (r *recordState) replayReaches(t float64, exact bool) {
	r.mu.Lock()
	defer r.mu.Unlock()
	if exact || t > r.replayAt {
		r.replayAt = t
	}
}

func (r *recordState) setReplayAudio(on bool) {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.replayAudio = on
}

// stopReplay asks the replay to stop, if one runs.
func (r *recordState) stopReplay() {
	r.mu.Lock()
	defer r.mu.Unlock()
	if r.replayCancel != nil {
		r.replayCancel()
	}
}

func (r *recordState) replaying() bool {
	r.mu.Lock()
	defer r.mu.Unlock()
	return r.replayCancel != nil
}
