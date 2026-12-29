package webapi

import (
	"context"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"
)

// Two actions at the same moment (two devices, a double tap): each test
// here failed before the actions waited for, or refused, each other.

// eventually waits for a condition, 10 s at most.
func eventually(t *testing.T, what string, ok func() bool) {
	t.Helper()
	for deadline := time.Now().Add(10 * time.Second); !ok(); time.Sleep(5 * time.Millisecond) {
		if time.Now().After(deadline) {
			t.Fatalf("waiting for %s", what)
		}
	}
}

func request(t *testing.T, method, url, body string) int {
	t.Helper()
	req, err := http.NewRequest(method, url, strings.NewReader(body))
	if err != nil {
		t.Fatal(err)
	}
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Error(err)
		return 0
	}
	resp.Body.Close()
	return resp.StatusCode
}

// heldCard is a card whose recorder lets it go only once release is closed.
type heldCard struct {
	io.ReadCloser
	once    sync.Once
	release chan struct{}
	open    *atomic.Int32
}

func (c *heldCard) Close() error {
	err := c.ReadCloser.Close()
	c.once.Do(func() {
		<-c.release
		c.open.Add(-1)
	})
	return err
}

// TestStartWhileStopping: while a recording is being stopped, its session
// is left alone and another recording waits for the card.
func TestStartWhileStopping(t *testing.T) {
	api, ts := cueServer(t)
	var open atomic.Int32
	var twice atomic.Bool
	release := make(chan struct{})
	live := liveSource(0)
	api.audio.source = func() (io.ReadCloser, error) {
		if open.Add(1) > 1 {
			twice.Store(true)
		}
		r, err := live()
		return &heldCard{ReadCloser: r, release: release, open: &open}, err
	}
	if code := post(t, ts.URL+"/api/record/start", ``); code != http.StatusOK {
		t.Fatalf("start: %d", code)
	}
	name := getRecord(t, ts.URL).Name
	stopped, started := make(chan int, 1), make(chan int, 1)
	go func() { stopped <- request(t, http.MethodPost, ts.URL+"/api/record/stop", ``) }()
	eventually(t, "the stop", func() bool { return !getRecord(t, ts.URL).Recording })

	if code := request(t, http.MethodDelete, ts.URL+"/api/sessions/"+name, ``); code != http.StatusConflict {
		t.Errorf("deleting the session being finished: %d", code)
	}
	if code := request(t, http.MethodPut, ts.URL+"/api/sessions/"+name+"/markers", `{"markers":[]}`); code != http.StatusConflict {
		t.Errorf("editing its markers: %d", code)
	}
	if code, _ := api.OpenLocal(name, 0); code != http.StatusConflict {
		t.Errorf("opening it: %d", code)
	}
	go func() { started <- request(t, http.MethodPost, ts.URL+"/api/record/start", ``) }()
	time.Sleep(100 * time.Millisecond) // time to open the card, were it not waiting
	close(release)
	if code := <-stopped; code != http.StatusOK {
		t.Errorf("stop: %d", code)
	}
	if code := <-started; code != http.StatusOK {
		t.Errorf("start while stopping: %d", code)
	}
	if twice.Load() {
		t.Error("the card was opened twice at once")
	}
	waitRecord(t, ts.URL, "the second recording's audio", func(v recordView) bool {
		return v.Recording && v.Name != name && v.Audio != nil && v.Audio.Seconds > 0
	})
	post(t, ts.URL+"/api/record/stop", ``)
	if code := request(t, http.MethodDelete, ts.URL+"/api/sessions/"+name, ``); code != http.StatusNoContent {
		t.Errorf("deleting it once finished: %d", code)
	}
}

// TestMonitorAfterDisconnect: listening without recording starts again
// after a recording ended by a disconnection too.
func TestMonitorAfterDisconnect(t *testing.T) {
	_, emuAddr := startEmu(t)
	_, ts := cueServer(t)
	post(t, ts.URL+"/api/connect", `{"addr":"`+emuAddr+`"}`)
	connected(t, ts.URL)
	post(t, ts.URL+"/api/cue/monitor", `{"on":true}`)
	waitCue(t, ts.URL, "the monitor", func(v cueView) bool { return v.Source == cueMonitor })
	if code := post(t, ts.URL+"/api/record/start", ``); code != http.StatusOK {
		t.Fatalf("start: %d", code)
	}
	post(t, ts.URL+"/api/disconnect", ``)
	if getRecord(t, ts.URL).Recording {
		t.Fatal("the recording goes on")
	}
	waitCue(t, ts.URL, "the monitor again", func(v cueView) bool { return v.Source == cueMonitor })
}

// TestOneReplay: of the replays to the console asked for together, one
// runs; one that cannot start leaves the way free.
func TestOneReplay(t *testing.T) {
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

	// no tracks to play: refused after the replay was reserved
	if code := post(t, ts.URL+"/api/replay/start", `{"session":"`+name+`","audio":true}`); code != http.StatusConflict {
		t.Fatalf("a soundcheck without tracks: %d", code)
	}
	if getRecord(t, ts.URL).Replaying {
		t.Fatal("the replay refused is still there")
	}
	var taken atomic.Int32
	var wg sync.WaitGroup
	_, cancel := context.WithCancel(context.Background())
	defer cancel()
	for range 8 {
		wg.Go(func() {
			if _, _, err := api.takeReplay(name, 0, cancel); err == nil {
				taken.Add(1)
			}
		})
	}
	wg.Wait()
	if n := taken.Load(); n != 1 {
		t.Errorf("%d replays at once", n)
	}
	if code := post(t, ts.URL+"/api/replay/start", `{"session":"`+name+`"}`); code != http.StatusConflict {
		t.Errorf("a replay during another: %d", code)
	}
}

// countedSink is a player program counted while it runs.
type countedSink struct {
	once sync.Once
	open *atomic.Int32
}

func (c *countedSink) Write(b []byte) (int, error) { return len(b), nil }
func (c *countedSink) Close() error {
	c.once.Do(func() { c.open.Add(-1) })
	return nil
}

// TestOneLaptopPlayer: choices made together leave one player, which stops.
func TestOneLaptopPlayer(t *testing.T) {
	api, ts := cueServer(t)
	var open atomic.Int32
	api.cue.sink = func() (io.WriteCloser, error) {
		open.Add(1)
		time.Sleep(20 * time.Millisecond) // a program takes its time to start
		return &countedSink{open: &open}, nil
	}
	var wg sync.WaitGroup
	for range 4 {
		wg.Go(func() {
			if code := request(t, http.MethodPut, ts.URL+"/api/cue/laptop", `{"channels":[3]}`); code != http.StatusOK {
				t.Errorf("laptop: %d", code)
			}
		})
	}
	wg.Wait()
	if n := open.Load(); n != 1 {
		t.Errorf("%d players", n)
	}
	request(t, http.MethodPut, ts.URL+"/api/cue/laptop", `{"channels":[]}`)
	eventually(t, "the player to stop", func() bool { return open.Load() == 0 })
}
