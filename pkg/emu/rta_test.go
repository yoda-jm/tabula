package emu

import (
	"encoding/binary"
	"math"
	"testing"
	"time"

	"github.com/yoda-jm/tabula/pkg/osc"
)

// rtaAt decodes /meters/15 at now into dB per band.
func rtaAt(t *testing.T, s *Server, now time.Time) [rtaBands]float64 {
	t.Helper()
	v := s.meterValues(15, nil, s.levels(now), now)
	if len(v) != rtaBands/2 {
		t.Fatalf("%d RTA values, want %d", len(v), rtaBands/2)
	}
	var out [rtaBands]float64
	for i, x := range v {
		out[2*i] = float64(int16(x)) / 256
		out[2*i+1] = float64(int16(x>>16)) / 256
	}
	return out
}

func apply(t *testing.T, s *Server, lines ...string) {
	t.Helper()
	for _, l := range lines {
		if _, err := s.Store().ApplyText(l, "test"); err != nil {
			t.Fatalf("%s: %v", l, err)
		}
	}
}

func TestRTAFollowsSource(t *testing.T) {
	s, addr := start(t)
	p := dial(t, addr)
	const band1k = 57 // 1015 Hz
	now := time.Now()

	// Channel 5 pulled down: the mains are silent, its input is not.
	p.send("/-action/setrtasrc", osc.Int(4))
	eventually(t, p, "/-stat/rtasource", 4)
	pre := rtaAt(t, s, now)
	if pre[band1k] < -80 {
		t.Fatalf("channel 5 before the EQ: %.1f dB at 1 kHz", pre[band1k])
	}

	// After the EQ, a +15 dB bell at 1 kHz shows.
	apply(t, s, "/ch/05/eq ON", "/ch/05/eq/2 PEQ 1k00 +15.00 2.0")
	s.setInt("/-stat/rtasource", 4+rtaPostEQ)
	post := rtaAt(t, s, now)
	if d := post[band1k] - pre[band1k]; d < 13 || d > 15.5 {
		t.Errorf("EQ bell: %+.1f dB at 1 kHz, want about +15", d)
	}
	if d := post[10] - pre[10]; math.Abs(d) > 0.5 {
		t.Errorf("EQ bell: %+.1f dB at 39 Hz, want 0", d)
	}

	// The low cut applies before the EQ too.
	apply(t, s, "/ch/05/preamp +0.0 OFF ON 24 200")
	s.setInt("/-stat/rtasource", 4)
	if d := rtaAt(t, s, now)[10] - pre[10]; d > -40 {
		t.Errorf("low cut at 200 Hz: %+.1f dB at 39 Hz", d)
	}

	// Dual GEQ A of FX slot 5, inserted on channel 5: band 18 (1 kHz) at +12 dB.
	apply(t, s, "/fx/5 GEQ2", "/ch/05/insert ON PRE FX5L")
	s.store.Set("/fx/5/par/18", osc.Float(0.9), "test")
	gq5a := 74 + 2*(5-1)
	s.setInt("/-stat/rtasource", int32(gq5a))
	pre = rtaAt(t, s, now)
	s.setInt("/-stat/rtasource", int32(gq5a+rtaPostEQ))
	post = rtaAt(t, s, now)
	if pre[band1k] < -80 {
		t.Fatalf("GEQ input: %.1f dB at 1 kHz", pre[band1k])
	}
	if d := post[band1k] - pre[band1k]; d < 10 || d > 12.5 {
		t.Errorf("GEQ band: %+.1f dB at 1 kHz, want about +11", d)
	}

	// Nothing is inserted on FX slot 6.
	s.setInt("/-stat/rtasource", int32(74+2*(6-1)))
	if v := rtaAt(t, s, now); v[band1k] != -128 {
		t.Errorf("GEQ not inserted: %.1f dB at 1 kHz, want -128", v[band1k])
	}
}

func TestRTABlob(t *testing.T) {
	s, addr := start(t)
	p := dial(t, addr)
	p.send("/-action/setrtasrc", osc.Int(0))
	// M32-Edit's request: an alias, the meter, two ints and a time factor;
	// it ignores blobs whose count is not 50.
	m := p.ask("/batchsubscribe", osc.String("meters/15"), osc.String("/meters/15"), osc.Int(0), osc.Int(0), osc.Int(1))
	if m.Address != "meters/15" || len(m.Args) != 1 || len(m.Args[0].Blob) != 204 {
		t.Fatalf("RTA reply %v", m)
	}
	if n := binary.LittleEndian.Uint32(m.Args[0].Blob); n != 50 {
		t.Errorf("RTA count %d", n)
	}
	p.send("/unsubscribe")
	drain(p)
	_ = s
}

func TestRTAFeedback(t *testing.T) {
	s, _ := start(t)
	s.cfg.Feedback = []Feedback{{Bus: 1, Freq: 2500, Margin: 4}}
	apply(t, s, "/ch/05/mix/01 ON +0.0 +0 PRE")
	s.setInt("/bus/01/mix/on", 1)
	now := time.Now()
	const ring = 70 // 2500 Hz
	s.setInt("/-stat/rtasource", 48+rtaPostEQ)
	v := rtaAt(t, s, now)
	if v[ring] < -12 {
		t.Fatalf("bus 1 rings at %.1f dB at 2.5 kHz, want about -8", v[ring])
	}
	for _, i := range []int{ring - 2, ring + 2, 57} {
		if d := v[ring] - v[i]; d < 15 {
			t.Errorf("band %d only %.1f dB under the ring: a ring sits in one band", i, d)
		}
	}
	// A 6 dB cut at 2.5 kHz brings the loop under unity: the ring stops.
	apply(t, s, "/bus/01/eq ON", "/bus/01/eq/2 PEQ 2k50 -6.00 8.0")
	if v := rtaAt(t, s, now); v[ring] > -20 {
		t.Errorf("after the cut: %.1f dB at 2.5 kHz, want the ring gone", v[ring])
	}
	// So does muting the wedge.
	apply(t, s, "/bus/01/eq/2 PEQ 2k50 +0.00 8.0")
	if v := rtaAt(t, s, now); v[ring] < -12 {
		t.Fatalf("cut undone: %.1f dB at 2.5 kHz, want the ring back", v[ring])
	}
	s.setInt("/bus/01/mix/on", 0)
	if v := rtaAt(t, s, now); v[ring] > -20 {
		t.Errorf("muted: %.1f dB at 2.5 kHz, want the ring gone", v[ring])
	}
}

func TestParseFeedback(t *testing.T) {
	fb, err := ParseFeedback("1:2500, 3:630:8,main:3150:3:12")
	if err != nil || len(fb) != 3 || fb[0] != (Feedback{1, 2500, 4, 0}) || fb[1] != (Feedback{3, 630, 8, 0}) || fb[2] != (Feedback{0, 3150, 3, 12}) {
		t.Fatalf("%v %v", fb, err)
	}
	for _, bad := range []string{"0:1000", "1", "1:5", "1:1000:x", "main:1000:3:40"} {
		if _, err := ParseFeedback(bad); err == nil {
			t.Errorf("%q: no error", bad)
		}
	}
}

func TestRTAMeasureMic(t *testing.T) {
	s, _ := start(t)
	s.cfg.MeasureMic = 32
	now := time.Now()
	s.setInt("/-stat/rtasource", 31)
	quiet := rtaAt(t, s, now)
	apply(t, s, "/config/osc -20 1k00 1k00 F1 PINK 18")
	s.setInt("/-stat/osc/on", 1)
	v := rtaAt(t, s, now)
	const b100, b1k = 24, 57 // 103 Hz, 1 kHz
	if v[b1k] < -30 || v[b1k] > -22 || v[b1k] == quiet[b1k] {
		t.Fatalf("pink noise at 1 kHz: %.1f dB", v[b1k])
	}
	if d := v[b100] - v[b1k]; d < 4 {
		t.Errorf("room bass: %+.1f dB at 100 Hz against 1 kHz", d)
	}
	// A main EQ cut at 100 Hz shows on the mic.
	apply(t, s, "/main/st/eq ON", "/main/st/eq/2 PEQ 100.0 -6.00 1.0")
	if d := rtaAt(t, s, now)[b100] - v[b100]; d > -4 {
		t.Errorf("main EQ cut: %+.1f dB at 100 Hz", d)
	}
	s.setInt("/-stat/osc/on", 0)
	if v := rtaAt(t, s, now); v[b1k] < -40 && quiet[b1k] > -40 {
		t.Errorf("oscillator off: the channel's own sound should be back")
	}
}

func TestRTAFeedbackMain(t *testing.T) {
	s, _ := start(t)
	s.cfg.Feedback = []Feedback{{Bus: 0, Freq: 3150, Margin: 3, Channel: 5}}
	apply(t, s, "/ch/05/mix ON +0.0 ON +0 OFF -oo")
	s.setInt("/main/st/mix/on", 1)
	s.setInt("/ch/05/mix/on", 1)
	s.setInt("/ch/05/mix/st", 1)
	s.store.Set("/ch/05/mix/fader", osc.Float(0.75), "test")
	s.store.Set("/main/st/mix/fader", osc.Float(0.75), "test")
	now := time.Now()
	const ring = 73 // 3150 Hz
	s.setInt("/-stat/rtasource", 70+rtaPostEQ)
	if v := rtaAt(t, s, now); v[ring] < -12 {
		t.Fatalf("main rings at %.1f dB at 3.15 kHz, want about -8", v[ring])
	}
	// A cut on the mic's own EQ stops it, the main EQ left alone.
	apply(t, s, "/ch/05/eq ON", "/ch/05/eq/3 PEQ 3k15 -6.00 8.0")
	if v := rtaAt(t, s, now); v[ring] > -20 {
		t.Errorf("after the cut on the channel: %.1f dB at 3.15 kHz", v[ring])
	}
}
