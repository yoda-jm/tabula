package webapi

import (
	"errors"
	"sync"
)

// activity is what tabula is doing that keeps something else from starting:
// a recording, a local replay, a replay to the console, a test of the
// input, a scene file being loaded. Each of them asks here first: the
// check and the reservation are one step, so two started at the same
// moment never both go on. Every start that succeeds has its end.
//
// Its lock is held for these few lines only and nothing is called with
// it: it may be taken with any other lock held.
type activity struct {
	mu sync.Mutex
	// recording: from the start being made to the stop; recName is the
	// session's, "" while it is being made
	recording bool
	recName   string
	// finishing counts the recordings of a session stopped, whose files are
	// being finished: the card, the disk and the session are still theirs
	finishing map[string]int
	local     string // the session of the local replay, opening or open
	replay    string // the session replayed to the console
	testing   bool   // the audio input is being tested
	loading   bool   // a scene file is being sent to the console
}

var (
	errRecording    = errors.New("already recording")
	errEnding       = errors.New("the last recording is still being finished: try again in a few seconds")
	errLocalOpen    = errors.New("a local replay is open: go back to the console first")
	errReplaying    = errors.New("already replaying")
	errInputTested  = errors.New("the audio input is being tested: try again in a few seconds")
	errInputInUse   = errors.New("the audio input is in use (recording or testing)")
	errSceneLoading = errors.New("a scene file is being loaded: replay once it is over")
)

// canRecordLocked says why a recording cannot start now.
func (a *activity) canRecordLocked() error {
	switch {
	case a.recording:
		return errRecording
	case a.local != "":
		return errors.New("a local replay is open: go back to the console to record")
	}
	return nil
}

// canRecord says why a recording could not start even once the card is free.
func (a *activity) canRecord() error {
	a.mu.Lock()
	defer a.mu.Unlock()
	return a.canRecordLocked()
}

// startRecording reserves a recording; recordingRuns, recordingFailed or
// recordingStopped follows.
func (a *activity) startRecording() error {
	a.mu.Lock()
	defer a.mu.Unlock()
	if err := a.canRecordLocked(); err != nil {
		return err
	}
	switch {
	case len(a.finishing) > 0:
		return errEnding
	case a.testing:
		return errInputTested
	}
	a.recording, a.recName = true, ""
	return nil
}

// recordingRuns: the recording reserved is made, in this session.
func (a *activity) recordingRuns(name string) {
	a.mu.Lock()
	defer a.mu.Unlock()
	a.recName = name
}

// recordingFailed: the recording reserved could not be made.
func (a *activity) recordingFailed() {
	a.mu.Lock()
	defer a.mu.Unlock()
	a.recording, a.recName = false, ""
}

// recordingStopped: the recording is over, its files are to be finished;
// recordingFinished follows.
func (a *activity) recordingStopped(name string) {
	a.mu.Lock()
	defer a.mu.Unlock()
	a.recording, a.recName = false, ""
	if a.finishing == nil {
		a.finishing = map[string]int{}
	}
	a.finishing[name]++
}

func (a *activity) recordingFinished(name string) {
	a.mu.Lock()
	defer a.mu.Unlock()
	if a.finishing[name]--; a.finishing[name] <= 0 {
		delete(a.finishing, name)
	}
}

// startLocal reserves the local replay of a session, until endLocal.
func (a *activity) startLocal(name string) error {
	a.mu.Lock()
	defer a.mu.Unlock()
	switch {
	case a.local != "":
		return errors.New("a local replay is open: close it first")
	case a.recording:
		return errors.New("a recording is running: stop it before a local replay")
	case a.finishing[name] > 0:
		return errEnding
	case a.replay != "":
		return errors.New("a replay to the console is running: stop it first")
	case a.testing:
		return errors.New("the audio input is being tested")
	}
	a.local = name
	return nil
}

func (a *activity) endLocal() {
	a.mu.Lock()
	defer a.mu.Unlock()
	a.local = ""
}

// startReplay reserves the replay of a session to the console, until
// endReplay.
func (a *activity) startReplay(name string) error {
	a.mu.Lock()
	defer a.mu.Unlock()
	switch {
	case a.local != "":
		return errLocalOpen
	case a.replay != "":
		return errReplaying
	case a.loading:
		return errSceneLoading
	}
	a.replay = name
	return nil
}

func (a *activity) endReplay() {
	a.mu.Lock()
	defer a.mu.Unlock()
	a.replay = ""
}

// startLoad reserves the loading of a scene file, until endLoad.
func (a *activity) startLoad() error {
	a.mu.Lock()
	defer a.mu.Unlock()
	switch {
	case a.replay != "":
		return errors.New("a session is being replayed onto the console")
	case a.loading:
		return errors.New("a scene file is being loaded")
	}
	a.loading = true
	return nil
}

func (a *activity) endLoad() {
	a.mu.Lock()
	defer a.mu.Unlock()
	a.loading = false
}

// startTest reserves a test of the audio input, until endTest. Whether a
// capture holds the card is for the caller to check: one that failed does
// not.
func (a *activity) startTest() error {
	a.mu.Lock()
	defer a.mu.Unlock()
	switch {
	case a.testing:
		return errInputInUse
	case len(a.finishing) > 0:
		return errEnding
	}
	a.testing = true
	return nil
}

func (a *activity) endTest() {
	a.mu.Lock()
	defer a.mu.Unlock()
	a.testing = false
}

func (a *activity) inputTested() bool {
	a.mu.Lock()
	defer a.mu.Unlock()
	return a.testing
}

// isRecording tells whether a recording runs or is being made.
func (a *activity) isRecording() bool {
	a.mu.Lock()
	defer a.mu.Unlock()
	return a.recording
}

// isFinishing tells whether a recording stopped is still being finished:
// its capture may hold the card.
func (a *activity) isFinishing() bool {
	a.mu.Lock()
	defer a.mu.Unlock()
	return len(a.finishing) > 0
}

// writes tells whether a session is being recorded, or finished after it:
// its files are not to be touched.
func (a *activity) writes(name string) bool {
	a.mu.Lock()
	defer a.mu.Unlock()
	return name != "" && (a.recording && a.recName == name || a.finishing[name] > 0)
}

// reads tells whether a session is being replayed, here or to the console.
func (a *activity) reads(name string) bool {
	a.mu.Lock()
	defer a.mu.Unlock()
	return name != "" && (a.replay == name || a.local == name)
}
