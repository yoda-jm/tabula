package webapi

import (
	"context"
	"errors"
	"net/http"
	"path/filepath"
	"testing"
	"time"

	"github.com/yoda-jm/tabula/pkg/session"
)

func recorder(t *testing.T, name string) *session.Recorder {
	t.Helper()
	rec, err := session.Start(filepath.Join(t.TempDir(), name), nil, "", "")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { rec.Stop() })
	return rec
}

// TestRecordStateOfItsRecording: what comes late from a recording that is
// over does not reach the next one.
func TestRecordStateOfItsRecording(t *testing.T) {
	var r recordState
	first, second := recorder(t, "first"), recorder(t, "second")
	r.begin()
	r.runs(first)
	r.begun()
	r.backupStarts(first)
	if r.withoutBackup() != nil {
		t.Error("a backup being started is started again")
	}
	if r.take() != first || r.take() != nil {
		t.Error("a recording is ended once")
	}
	if sent, _ := r.backupEnds(); sent {
		t.Error("the console was not asked to record yet")
	}
	r.runs(second)
	if r.backupStarted(first, session.USBBackup{File: "/first.wav"}, true) {
		t.Error("the backup of the first recording goes to the second")
	}
	r.fail(first, "late")
	if v := r.view(); v.Error != "" || v.USB.File != "" || v.Name != "second" {
		t.Errorf("view: %+v", v)
	}
	if r.withoutBackup() != second {
		t.Error("the second recording can have a backup")
	}
	r.backupStarts(second)
	if !r.backupStarted(second, session.USBBackup{File: "/second.wav"}, true) {
		t.Error("the backup of the second recording")
	}
	if sent, file := r.backupEnds(); !sent || file != "/second.wav" {
		t.Errorf("backup: %v %q", sent, file)
	}
}

// TestStopWaitsForTheStart: a stop asked while the recording starts comes
// after it.
func TestStopWaitsForTheStart(t *testing.T) {
	var r recordState
	rec := recorder(t, "show")
	r.begin()
	stopped := make(chan *session.Recorder, 1)
	go func() {
		r.waitStart()
		stopped <- r.take()
	}()
	r.runs(rec)
	select {
	case <-stopped:
		t.Fatal("stopped before the start was settled")
	case <-time.After(30 * time.Millisecond):
	}
	r.begun()
	if <-stopped != rec {
		t.Error("the recording goes on")
	}
}

func TestReplayState(t *testing.T) {
	var r recordState
	ctx, cancel := context.WithCancel(context.Background())
	r.stopReplay() // none: nothing
	r.replayStarts("show", 10, cancel)
	r.replayReaches(5, false)
	if v := r.view(); !v.Replaying || v.ReplayOf != "show" || v.ReplayAt != 10 {
		t.Errorf("view: %+v", v)
	}
	r.replayReaches(5, true)
	r.stopReplay()
	if ctx.Err() == nil || !r.replaying() || r.view().ReplayAt != 5 {
		t.Error("a replay asked to stop runs until it has")
	}
	r.replayEnds(ctx.Err())
	if v := r.view(); v.Replaying || v.Error != "" {
		t.Errorf("stopped: %+v", v)
	}
	r.replayStarts("show", 0, cancel)
	r.replayEnds(errors.New("lost"))
	if r.view().Error != "lost" {
		t.Error("the error is not told")
	}
}

// TestRecordStatusDuringConnect: the Record page answers while the server's
// lock is held (the console being let go).
func TestRecordStatusDuringConnect(t *testing.T) {
	api, ts := cueServer(t)
	api.mu.Lock()
	defer api.mu.Unlock()
	done := make(chan int, 1)
	go func() { done <- request(t, http.MethodGet, ts.URL+"/api/record", ``) }()
	select {
	case code := <-done:
		if code != http.StatusOK {
			t.Errorf("record: %d", code)
		}
	case <-time.After(5 * time.Second):
		t.Error("the Record page waits for the console")
	}
}
