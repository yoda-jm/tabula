package audio

import (
	"errors"
	"fmt"
	"slices"
	"sync"
	"sync/atomic"
)

// Taps: a live copy of some channels of a running capture, to listen to
// them (CUE) while they are recorded, or while the capture writes nothing.
// The copy is made as the stream is read, before the files are written, so
// a slow disk does not delay it; a listener that does not keep up loses
// blocks (its queue is short): neither the recording nor the other
// listeners ever wait for it.

// tapDepth is how many blocks (about 10 ms each with arecord) a listener
// may fall behind before blocks are dropped: a bound to the latency it
// adds (a variable for the tests).
var tapDepth = 32

// Tap receives some channels of a capture, as they are read.
type Tap struct {
	// Channels are the device channels received (1-based), in the order
	// of the interleaved samples.
	Channels []int
	// Rate is the stream's sample rate.
	Rate int

	c       chan []int32
	dropped atomic.Int64
	closed  bool // under Capture.tapMu
}

// C receives blocks of interleaved samples (full scale at ±2³¹), one value
// per channel of Channels per frame. It is closed when the capture ends or
// the tap is removed.
func (t *Tap) C() <-chan []int32 { return t.c }

// Dropped is how many blocks were lost because the listener was late.
func (t *Tap) Dropped() int64 { return t.dropped.Load() }

// errTapOver is a tap asked of a capture that is over.
var errTapOver = errors.New("the capture is over")

// Tap starts copying the device channels chans (1-based) to a new tap.
func (c *Capture) Tap(chans []int) (*Tap, error) {
	if len(chans) == 0 {
		return nil, errors.New("no channel to listen to")
	}
	for _, ch := range chans {
		if ch < 1 || ch > c.cfg.Channels {
			return nil, fmt.Errorf("channel %d: the card sends %d", ch, c.cfg.Channels)
		}
	}
	t := &Tap{Channels: slices.Clone(chans), Rate: c.cfg.Rate, c: make(chan []int32, tapDepth)}
	c.tapMu.Lock()
	defer c.tapMu.Unlock()
	if c.tapsOver {
		return nil, errTapOver
	}
	c.taps = append(c.taps, t)
	return t, nil
}

// Untap stops a tap and closes its channel; a tap already closed is left
// alone.
func (c *Capture) Untap(t *Tap) {
	c.tapMu.Lock()
	defer c.tapMu.Unlock()
	c.taps = slices.DeleteFunc(c.taps, func(o *Tap) bool { return o == t })
	if !t.closed {
		t.closed = true
		close(t.c)
	}
}

// Tapped is how many taps the capture feeds.
func (c *Capture) Tapped() int {
	c.tapMu.Lock()
	defer c.tapMu.Unlock()
	return len(c.taps)
}

// closeTaps ends every tap: the capture is over.
func (c *Capture) closeTaps() {
	c.tapMu.Lock()
	defer c.tapMu.Unlock()
	c.tapsOver = true
	for _, t := range c.taps {
		if !t.closed {
			t.closed = true
			close(t.c)
		}
	}
	c.taps = nil
}

// tapper cuts a stream into whole frames for the taps: a frame may be
// split between two reads. One per stream (a recorder started again
// starts on a frame).
type tapper struct {
	c     *Capture
	f     sampleFormat
	frame int // bytes
	carry []byte
	mu    *sync.Mutex
}

func (c *Capture) newTapper(f sampleFormat) *tapper {
	return &tapper{c: c, f: f, frame: f.size * c.cfg.Channels, mu: &c.tapMu}
}

// feed passes the whole frames of b (after what was left of the last
// read) to the taps, and keeps the rest.
func (tp *tapper) feed(b []byte) {
	if tp.frame == 0 {
		return
	}
	tp.mu.Lock()
	defer tp.mu.Unlock()
	if len(tp.c.taps) == 0 { // keep in step with the frames all the same
		if r := (len(tp.carry) + len(b)) % tp.frame; r <= len(b) {
			tp.carry = append(tp.carry[:0], b[len(b)-r:]...)
		} else { // still the frame begun before
			tp.carry = append(tp.carry, b...)
		}
		return
	}
	data := b
	if len(tp.carry) > 0 {
		data = append(tp.carry, b...)
	}
	n := len(data) / tp.frame
	for _, t := range tp.c.taps {
		k := len(t.Channels)
		out := make([]int32, n*k)
		for i, ch := range t.Channels {
			off := (ch - 1) * tp.f.size
			for j := range n {
				out[j*k+i] = tp.f.sample(data[j*tp.frame+off:])
			}
		}
		select {
		case t.c <- out:
		default:
			t.dropped.Add(1)
		}
	}
	tp.carry = append([]byte(nil), data[n*tp.frame:]...)
}
