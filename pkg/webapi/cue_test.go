package webapi

import (
	"encoding/binary"
	"io"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/yoda-jm/tabula/pkg/audio"
)

// cueServer is tabula with audio on, its card an in-process recorder (32
// channels, each sample its channel number in the high byte).
func cueServer(t *testing.T) (*Server, *httptest.Server) {
	t.Helper()
	api := New(quiet)
	sessions := t.TempDir()
	api.SetSessionsDir(sessions)
	cfg := audio.DefaultConfig()
	cfg.Enabled, cfg.Recorder, cfg.Device, cfg.Tracks = true, "arecord", "hw:CARD=X32,DEV=0", "1-4"
	api.SetAudioConfig(cfg, filepath.Join(sessions, "audio.json"))
	api.audio.source = liveSource(0)
	ts := httptest.NewServer(api.Handler(http.NotFoundHandler()))
	t.Cleanup(func() {
		api.StopRecording()
		api.StopCue()
		ts.Close()
	})
	return api, ts
}

func getCueView(t *testing.T, url string) cueView {
	t.Helper()
	var v cueView
	getJSON(t, url+"/api/cue", &v)
	return v
}

func waitCue(t *testing.T, url, what string, ok func(cueView) bool) cueView {
	t.Helper()
	for deadline := time.Now().Add(10 * time.Second); ; time.Sleep(20 * time.Millisecond) {
		v := getCueView(t, url)
		if ok(v) {
			return v
		}
		if time.Now().After(deadline) {
			t.Fatalf("waiting for %s: %+v", what, v)
		}
	}
}

// listen opens a CUE stream and checks its first samples: 16-bit, each
// channel's number in the high byte.
func listen(t *testing.T, url, ch string, want ...int) *http.Response {
	t.Helper()
	resp, err := http.Get(url + "/api/cue/stream?ch=" + ch)
	if err != nil {
		t.Fatal(err)
	}
	if resp.StatusCode != http.StatusOK || resp.Header.Get("X-Cue-Rate") != "48000" ||
		resp.Header.Get("X-Cue-Channels") != string(rune('0'+len(want))) {
		resp.Body.Close()
		t.Fatalf("stream %s: %s %v", ch, resp.Status, resp.Header)
	}
	buf := make([]byte, 480*2*len(want))
	if _, err := io.ReadFull(resp.Body, buf); err != nil {
		t.Fatal(err)
	}
	for i := 0; i < len(buf); i += 2 {
		if got := int(binary.LittleEndian.Uint16(buf[i:])); got != want[i/2%len(want)]<<8 {
			t.Fatalf("sample %d: %#x, want channel %d", i/2, got, want[i/2%len(want)])
		}
	}
	return resp
}

// ended tells whether a stream ends (its capture over) within a few seconds.
func ended(resp *http.Response) bool {
	done := make(chan struct{})
	go func() {
		io.Copy(io.Discard, resp.Body)
		close(done)
	}()
	select {
	case <-done:
		return true
	case <-time.After(5 * time.Second):
		resp.Body.Close()
		return false
	}
}

// TestCueMonitor: listening without recording captures the card and
// writes nothing; a browser hears a channel or a pair; the card is busy
// for an input test meanwhile.
func TestCueMonitor(t *testing.T) {
	api, ts := cueServer(t)
	if v := getCueView(t, ts.URL); v.Source != "" || v.Monitor || v.Channels != 32 || v.Laptop.Device == "" {
		t.Fatalf("at first: %+v", v)
	}
	resp, err := http.Get(ts.URL + "/api/cue/stream?ch=3")
	if err != nil {
		t.Fatal(err)
	}
	resp.Body.Close()
	if resp.StatusCode != http.StatusConflict {
		t.Errorf("nothing captured: %s", resp.Status)
	}
	if code := post(t, ts.URL+"/api/cue/monitor", `{"on":true}`); code != http.StatusOK {
		t.Fatalf("monitor: %d", code)
	}
	waitCue(t, ts.URL, "the monitor", func(v cueView) bool {
		return v.Source == cueMonitor && v.Monitor && v.Status != nil && v.Status.State == audio.Recording
	})
	for _, ch := range []string{"0", "33", "1,2,3", "x"} {
		r, err := http.Get(ts.URL + "/api/cue/stream?ch=" + ch)
		if err != nil {
			t.Fatal(err)
		}
		r.Body.Close()
		if r.StatusCode == http.StatusOK {
			t.Errorf("?ch=%s: %s", ch, r.Status)
		}
	}
	mono := listen(t, ts.URL, "3", 3)
	pair := listen(t, ts.URL, "23,24", 23, 24)
	if v := getCueView(t, ts.URL); v.Listeners != 2 {
		t.Errorf("listeners: %d", v.Listeners)
	}
	if code := post(t, ts.URL+"/api/audio/test", ``); code != http.StatusConflict {
		t.Errorf("input test while listening: %d", code)
	}
	if code := post(t, ts.URL+"/api/cue/monitor", `{"on":false}`); code != http.StatusOK {
		t.Fatalf("monitor off: %d", code)
	}
	if !ended(mono) || !ended(pair) {
		t.Error("the streams go on once the monitor stopped")
	}
	v := waitCue(t, ts.URL, "no listener", func(v cueView) bool { return v.Listeners == 0 })
	if v.Source != "" || v.Monitor {
		t.Errorf("monitor off: %+v", v)
	}
	if api.cue.monitor() != nil {
		t.Error("the monitor is kept")
	}
}

// TestCueRecording: a recording takes the card from the monitor; CUE
// listens to the recording's capture, then to the monitor again once the
// recording stops.
func TestCueRecording(t *testing.T) {
	_, ts := cueServer(t)
	post(t, ts.URL+"/api/cue/monitor", `{"on":true}`)
	waitCue(t, ts.URL, "the monitor", func(v cueView) bool { return v.Source == cueMonitor })
	before := listen(t, ts.URL, "5", 5)
	if code := post(t, ts.URL+"/api/record/start", `{}`); code != http.StatusOK {
		t.Fatalf("record: %d", code)
	}
	if !ended(before) {
		t.Error("the monitor's stream goes on")
	}
	v := waitCue(t, ts.URL, "the recording's capture", func(v cueView) bool { return v.Source == cueRecording })
	if !v.Monitor {
		t.Errorf("the monitor does not wait for the recording: %+v", v)
	}
	// while recording, the monitor is what happens after it: off, then on again
	post(t, ts.URL+"/api/cue/monitor", `{"on":false}`)
	if v := getCueView(t, ts.URL); v.Monitor || v.Source != cueRecording {
		t.Errorf("no monitor after the recording: %+v", v)
	}
	if code := post(t, ts.URL+"/api/cue/monitor", `{"on":true}`); code != http.StatusOK || !getCueView(t, ts.URL).Monitor {
		t.Errorf("monitor after the recording: %d", code)
	}
	during := listen(t, ts.URL, "5", 5)
	if code := post(t, ts.URL+"/api/record/stop", `{}`); code != http.StatusOK {
		t.Fatalf("stop: %d", code)
	}
	if !ended(during) {
		t.Error("the recording's stream goes on")
	}
	waitCue(t, ts.URL, "the monitor again", func(v cueView) bool { return v.Source == cueMonitor && v.Monitor })
	listen(t, ts.URL, "5", 5).Body.Close()
}

// pipeSink is a player program that is a pipe.
type pipeSink struct{ r *io.PipeReader }

func (p *pipeSink) open() (io.WriteCloser, error) {
	r, w := io.Pipe()
	p.r = r
	return w, nil
}

// TestCueLaptop: the channels play on this machine as stereo s32le: a
// channel in both ears, a pair left and right; it follows the capture.
func TestCueLaptop(t *testing.T) {
	api, ts := cueServer(t)
	sink := &pipeSink{}
	api.cue.sink = sink.open
	put := func(body string) int {
		req, _ := http.NewRequest(http.MethodPut, ts.URL+"/api/cue/laptop", strings.NewReader(body))
		resp, err := http.DefaultClient.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		resp.Body.Close()
		return resp.StatusCode
	}
	if code := put(`{"channels":[1,2,3]}`); code != http.StatusBadRequest {
		t.Errorf("three channels: %d", code)
	}
	if code := put(`{"channels":[23,24]}`); code != http.StatusOK {
		t.Fatalf("laptop: %d", code)
	}
	if v := getCueView(t, ts.URL); v.Laptop.Playing || len(v.Laptop.Channels) != 2 {
		t.Errorf("nothing captured yet: %+v", v.Laptop)
	}
	post(t, ts.URL+"/api/cue/monitor", `{"on":true}`)
	// until reads frames until one is l and r at full level, and says how
	// many in between were neither silence nor that (a fade); none may be
	// louder than the loudest channel.
	until := func(l, r int) int {
		t.Helper()
		frame := make([]byte, 8)
		faded := 0
		for n := 0; n < 48000; n++ {
			if _, err := io.ReadFull(sink.r, frame); err != nil {
				t.Fatal(err)
			}
			a, b := int32(binary.LittleEndian.Uint32(frame)), int32(binary.LittleEndian.Uint32(frame[4:]))
			if a == int32(l<<24) && b == int32(r<<24) {
				return faded
			}
			if a < 0 || b < 0 || a > 24<<24 || b > 24<<24 {
				t.Fatalf("frame %d: %#x %#x", n, a, b)
			}
			if a != 0 {
				faded++
			}
		}
		t.Fatalf("never %d/%d", l, r)
		return 0
	}
	read := func(l, r int) {
		t.Helper()
		buf := make([]byte, 480*8)
		if _, err := io.ReadFull(sink.r, buf); err != nil {
			t.Fatal(err)
		}
		for i := 0; i < len(buf); i += 8 {
			if binary.LittleEndian.Uint32(buf[i:]) != uint32(l<<24) || binary.LittleEndian.Uint32(buf[i+4:]) != uint32(r<<24) {
				t.Fatalf("frame %d: % x", i/8, buf[i:i+8])
			}
		}
	}
	// it fades in: the frames reach the channels' level, then stay there
	if faded := until(23, 24); faded < 1000 {
		t.Errorf("faded in over %d frames", faded)
	}
	read(23, 24)
	waitCue(t, ts.URL, "playing", func(v cueView) bool { return v.Laptop.Playing })
	first := sink.r
	if code := put(`{"channels":[7]}`); code != http.StatusOK {
		t.Fatalf("laptop: %d", code)
	}
	// the same player: 23/24 fade out, 7 fades in, nothing louder meanwhile
	if faded := until(7, 7); faded < 1000 {
		t.Errorf("crossfaded over %d frames", faded)
	}
	if sink.r != first {
		t.Error("a new player for other channels")
	}
	read(7, 7)
	if code := put(`{"channels":[]}`); code != http.StatusOK {
		t.Fatalf("laptop off: %d", code)
	}
	if _, err := io.Copy(io.Discard, sink.r); err != nil {
		t.Errorf("the player: %v", err)
	}
	if v := getCueView(t, ts.URL); len(v.Laptop.Channels) != 0 {
		t.Errorf("laptop off: %+v", v.Laptop)
	}
}

func TestPCM16(t *testing.T) {
	for _, c := range []struct {
		in   int32
		want int16
	}{{0, 0}, {1 << 16, 1}, {1<<15 - 1, 0}, {1 << 15, 1}, {-1 << 16, -1}, {1<<31 - 1, 1<<15 - 1}, {-1 << 31, -1 << 15}} {
		if got := int16(pcm16(c.in)); got != c.want {
			t.Errorf("pcm16(%#x) = %d, want %d", c.in, got, c.want)
		}
	}
}
