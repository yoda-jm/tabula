package audio

import (
	"io"
	"testing"
	"time"
)

// gate is a source written by the test: the capture reads what it sends.
func gate() (func() (io.ReadCloser, error), *io.PipeWriter) {
	pr, pw := io.Pipe()
	return func() (io.ReadCloser, error) { return pr, nil }, pw
}

// send writes frames cut through frames, as a recorder's reads may be.
func send(t *testing.T, w io.Writer, data []byte) {
	t.Helper()
	for len(data) > 0 {
		n := min(len(data), 777)
		if _, err := w.Write(data[:n]); err != nil {
			t.Error(err)
			return
		}
		data = data[n:]
	}
}

// collect reads a tap until it is closed or has want frames.
func collect(t *testing.T, tp *Tap, want int) []int32 {
	t.Helper()
	var got []int32
	timeout := time.After(10 * time.Second)
	for len(got) < want*len(tp.Channels) {
		select {
		case b, ok := <-tp.C():
			if !ok {
				return got
			}
			got = append(got, b...)
		case <-timeout:
			t.Fatalf("%d samples of %d", len(got), want*len(tp.Channels))
		}
	}
	return got
}

// TestTap: a listener receives the channels it asks for, in its order,
// every frame of them while it keeps up, the files written meanwhile.
func TestTap(t *testing.T) {
	// every frame must arrive: a queue long enough for a test machine
	// that leaves the listener aside for a moment (TestTapSlowListener
	// checks the drops)
	defer func(d int) { tapDepth = d }(tapDepth)
	tapDepth = 1 << 16
	src, pw := gate()
	dir := t.TempDir()
	c, err := Start(Config{Recorder: "custom", Command: "x", Channels: 4, Tracks: "1-2"}, dir,
		Options{Source: src, freeSpace: func(string) (uint64, error) { return 100e9, nil }})
	if err != nil {
		t.Fatal(err)
	}
	if _, err := c.Tap([]int{5}); err == nil {
		t.Error("a channel the card does not send")
	}
	tp, err := c.Tap([]int{3, 1})
	if err != nil {
		t.Fatal(err)
	}
	if tp.Rate != 48000 || c.Tapped() != 1 {
		t.Errorf("tap: %+v, %d", tp, c.Tapped())
	}
	const n = 5000
	go send(t, pw, frames(4, 0, n))
	got := collect(t, tp, n)
	if len(got) != 2*n {
		t.Fatalf("%d samples", len(got))
	}
	for k := range n {
		if got[2*k] != sampleAt(3, k) || got[2*k+1] != sampleAt(1, k) {
			t.Fatalf("frame %d: %#x %#x", k, got[2*k], got[2*k+1])
		}
	}
	c.Untap(tp)
	if _, ok := <-tp.C(); ok || c.Tapped() != 0 {
		t.Error("untapped: still open")
	}
	c.Untap(tp) // twice: nothing
	waitFor(t, c, "the files", func(st Status) bool { return st.Frames == n })
	tp2, _ := c.Tap([]int{2})
	pw.Close()
	st := c.Stop()
	if _, ok := <-tp2.C(); ok {
		t.Error("the capture is over: the tap is not closed")
	}
	if _, err := c.Tap([]int{1}); err != errTapOver {
		t.Errorf("tap after the end: %v", err)
	}
	if st.Frames != n {
		t.Errorf("recorded %d frames", st.Frames)
	}
}

// TestTapSlowListener: a listener that does not read loses blocks; the
// recording does not wait for it.
func TestTapSlowListener(t *testing.T) {
	const n = 48000
	dir := t.TempDir()
	c, err := Start(Config{Recorder: "custom", Command: "x", Channels: 2}, dir,
		Options{Source: pipeSource(frames(2, 0, n), false), freeSpace: func(string) (uint64, error) { return 100e9, nil }})
	if err != nil {
		t.Fatal(err)
	}
	tp, err := c.Tap([]int{1})
	if err != nil {
		t.Fatal(err)
	}
	waitFor(t, c, "every frame recorded", func(st Status) bool { return st.Frames == n })
	if st := c.Stop(); st.Frames != n || st.Error != "" {
		t.Errorf("recorded: %+v", st)
	}
	if tp.Dropped() == 0 || len(tp.C()) != tapDepth {
		t.Errorf("dropped %d, queued %d", tp.Dropped(), len(tp.C()))
	}
}

// TestMonitorRecovers: a capture writing nothing, to listen, is started
// again when its recorder stops, like a recording; its listeners go on.
func TestMonitorRecovers(t *testing.T) {
	shorten(t)
	src := &sources{streams: []func() (io.ReadCloser, error){
		pipeSource(frames(2, 0, 1000), true), // then the stream ends
		nil,                                  // not back yet
		pipeSource(frames(2, 0, 1000), false),
	}}
	c, err := Start(Config{Recorder: "custom", Command: "x", Channels: 2}, "", Options{Source: src.next, Monitor: true})
	if err != nil {
		t.Fatal(err)
	}
	tp, err := c.Tap([]int{2})
	if err != nil {
		t.Fatal(err)
	}
	waitFor(t, c, "the audio back", func(st Status) bool { return st.State == Recording && len(st.Gaps) == 1 })
	got := collect(t, tp, 1000) // what the tap missed of the first stream is gone; the second is heard
	if len(got) < 1000 || got[len(got)-1] != sampleAt(2, 999) {
		t.Errorf("heard %d samples, last %#x", len(got), got[len(got)-1])
	}
	if st := c.Stop(); st.State != Stopped || st.Bytes != 0 || st.Tracks[0].File != "" {
		t.Errorf("stopped: %+v", st)
	}
}
