package webapi

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/yoda-jm/tabula/pkg/audio"
	"github.com/yoda-jm/tabula/pkg/session"
)

func capture(t *testing.T) *audio.Capture {
	t.Helper()
	cfg := audio.DefaultConfig()
	cfg.Recorder, cfg.Device = "arecord", "hw:CARD=X32,DEV=0"
	c, err := audio.Start(cfg, "", audio.Options{Log: quiet, Source: liveSource(0), Monitor: true})
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { c.Stop() })
	return c
}

// TestCaptureOfItsRecording: a capture belongs to one recording; what comes
// late from another one changes nothing.
func TestCaptureOfItsRecording(t *testing.T) {
	var a audioState
	first, second := new(session.Recorder), new(session.Recorder)
	old, c := capture(t), capture(t)
	a.attach(first, old, nil)
	if !a.beginRestart(first, old) {
		t.Fatal("no restart")
	}
	if a.beginRestart(first, nil) {
		t.Error("two restarts at once")
	}
	done := make(chan struct{})
	if got, prev := a.detach(done); got != nil || prev != nil {
		t.Errorf("stopped during the restart: %v, %v", got, prev)
	}
	a.attach(second, nil, nil)
	if a.endRestart(first, c, nil) {
		t.Error("the capture of the recording stopped goes to the next one")
	}
	if rec, got := a.current(); rec != second || got != nil {
		t.Errorf("current: %v, %v", rec, got)
	}
	if !a.beginRestart(second, nil) || !a.endRestart(second, c, nil) || !a.holdsCard() {
		t.Error("the second recording does not get its capture")
	}
	a.setProblems(old, []string{"late"})
	if st := a.status(); st == nil || len(st.Warnings) > 0 {
		t.Errorf("status: %+v", st)
	}
	if a.toSave(first) != nil {
		t.Error("the first recording is told of the second's capture")
	}
	if _, prev := a.detach(make(chan struct{})); prev != done {
		t.Error("the recording before is not waited for")
	}
	if a.holdsCard() {
		t.Error("the card is held after the recording")
	}
}

// TestCardTogether: recordings, the monitor, tests of the input and pages
// reading, all at once: no deadlock, no race (-race), and the card is free
// at the end. The calls go straight to the handler: through the network they
// would use up the ports of a Mac.
func TestCardTogether(t *testing.T) {
	old := testFor
	testFor = 20 * time.Millisecond
	t.Cleanup(func() { testFor = old })
	api, ts := cueServer(t)
	h := api.Handler(http.NotFoundHandler())
	stop := time.Now().Add(1500 * time.Millisecond)
	var wg sync.WaitGroup
	loop := func(calls ...func()) {
		wg.Go(func() {
			for i := 0; time.Now().Before(stop); i++ {
				calls[i%len(calls)]()
			}
		})
	}
	send := func(method, path, body string) func() {
		return func() {
			req := httptest.NewRequest(method, "http://127.0.0.1:8033"+path, strings.NewReader(body))
			req.RemoteAddr = "127.0.0.1:50000"
			w := httptest.NewRecorder()
			h.ServeHTTP(w, req)
			if w.Code == http.StatusForbidden || w.Code == http.StatusNotFound {
				t.Errorf("%s %s: %d", method, path, w.Code)
			}
		}
	}
	call := func(path, body string) func() { return send(http.MethodPost, path, body) }
	get := func(path string) func() { return send(http.MethodGet, path, ``) }
	loop(call("/api/record/start", ``), call("/api/record/stop", ``))
	loop(call("/api/record/stop", ``), call("/api/record/start", ``))
	loop(call("/api/cue/monitor", `{"on":true}`), call("/api/cue/monitor", `{"on":false}`))
	loop(call("/api/audio/test", ``), call("/api/audio/restart", ``))
	loop(get("/api/cue"), get("/api/record"), get("/api/audio"), get("/api/status"))
	done := make(chan struct{})
	go func() { wg.Wait(); close(done) }()
	select {
	case <-done:
	case <-time.After(30 * time.Second):
		t.Fatal("stuck")
	}
	api.StopRecording()
	api.stopMonitor()
	if code := post(t, ts.URL+"/api/audio/test", ``); code != http.StatusOK {
		t.Errorf("the card is not free: %d", code)
	}
}
