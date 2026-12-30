package webapi

import (
	"errors"
	"net/http"
	"net/http/httptest"
	"sync"
	"sync/atomic"
	"testing"
)

// TestActivity: what may start while something else runs, and once it is over.
func TestActivity(t *testing.T) {
	type start struct {
		name string
		do   func(a *activity) error
	}
	record := start{"record", (*activity).startRecording}
	local := start{"local", func(a *activity) error { return a.startLocal("b") }}
	replay := start{"replay", func(a *activity) error { return a.startReplay("b") }}
	load := start{"load", (*activity).startLoad}
	test := start{"test", (*activity).startTest}
	all := []start{record, local, replay, load, test}
	for _, c := range []struct {
		name    string
		begin   func(a *activity) error
		end     func(a *activity)
		refused string // of all, space separated
	}{
		{"recording being made", record.do, (*activity).recordingFailed, "record local"},
		{"recording", func(a *activity) error { err := record.do(a); a.recordingRuns("a"); return err },
			func(a *activity) { a.recordingStopped("a"); a.recordingFinished("a") }, "record local"},
		{"recording being finished", func(a *activity) error { err := record.do(a); a.recordingStopped("a"); return err },
			func(a *activity) { a.recordingFinished("a") }, "record test"},
		{"the session itself being finished", func(a *activity) error { err := record.do(a); a.recordingStopped("b"); return err },
			func(a *activity) { a.recordingFinished("b") }, "record local test"},
		{"local replay", local.do, (*activity).endLocal, "record local replay"},
		{"replay", replay.do, (*activity).endReplay, "local replay load"},
		{"scene file", load.do, (*activity).endLoad, "replay load"},
		{"input test", test.do, (*activity).endTest, "record local test"},
	} {
		t.Run(c.name, func(t *testing.T) {
			got := ""
			for _, s := range all {
				var a activity
				if err := c.begin(&a); err != nil {
					t.Fatal(err)
				}
				if s.do(&a) != nil {
					if got != "" {
						got += " "
					}
					got += s.name
					c.end(&a)
					if err := s.do(&a); err != nil {
						t.Errorf("%s once it is over: %v", s.name, err)
					}
				}
			}
			if got != c.refused {
				t.Errorf("refused: %q, want %q", got, c.refused)
			}
		})
	}
}

// TestActivityTogether: a recording and a local replay exclude each other
// however many ask at once.
func TestActivityTogether(t *testing.T) {
	for range 200 {
		var a activity
		var on atomic.Int32
		var wg sync.WaitGroup
		for i := range 8 {
			wg.Go(func() {
				start := a.startRecording
				if i%2 == 0 {
					start = func() error { return a.startLocal("s") }
				}
				if start() == nil {
					on.Add(1)
				}
			})
		}
		wg.Wait()
		if n := on.Load(); n != 1 {
			t.Fatalf("%d at once", n)
		}
	}
}

// TestSessionInUse: whose files are written, whose are read.
func TestSessionInUse(t *testing.T) {
	var a activity
	a.startRecording()
	if a.writes("a") || a.writes("") {
		t.Error("a session is written before it is made")
	}
	a.recordingRuns("a")
	if !a.writes("a") || a.writes("b") {
		t.Error("recording a")
	}
	a.recordingStopped("a")
	a.recordingStopped("a") // the same second, twice
	a.recordingFinished("a")
	if !a.writes("a") || !a.isFinishing() || a.isRecording() {
		t.Error("finishing a")
	}
	a.recordingFinished("a")
	if a.writes("a") || a.isFinishing() {
		t.Error("a is finished")
	}
	a.startReplay("c")
	if !a.reads("c") || a.reads("a") || a.reads("") {
		t.Error("replaying c")
	}
}

// TestReplayDuringLoad: a replay does not write to the console among the
// lines of a scene file.
func TestReplayDuringLoad(t *testing.T) {
	_, emuAddr := startEmu(t)
	api := New(quiet)
	api.SetSessionsDir(t.TempDir())
	ts := httptest.NewServer(api.Handler(http.NotFoundHandler()))
	defer ts.Close()
	post(t, ts.URL+"/api/connect", `{"addr":"`+emuAddr+`"}`)
	connected(t, ts.URL)
	post(t, ts.URL+"/api/record/start", ``)
	name := getRecord(t, ts.URL).Name
	post(t, ts.URL+"/api/record/stop", ``)
	post(t, ts.URL+"/api/arm", `{"armed":true}`)
	if err := api.act.startLoad(); err != nil {
		t.Fatal(err)
	}
	if _, _, err := api.takeReplay(name, 0, func() {}); !errors.Is(err, errSceneLoading) {
		t.Errorf("replay during a load: %v", err)
	}
	api.act.endLoad()
	if code := post(t, ts.URL+"/api/replay/start", `{"session":"`+name+`"}`); code != http.StatusAccepted {
		t.Errorf("replay after it: %d", code)
	}
	waitRecord(t, ts.URL, "the end of the replay", func(v recordView) bool { return !v.Replaying })
}
