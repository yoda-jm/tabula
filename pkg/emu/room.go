package emu

import (
	"math"
)

// A measurement mic, for trying a PA EQ on pink noise: with MeasureMic set,
// that channel hears the PA as a room would make it sound while the
// oscillator plays pink noise into the main L/R. Its RTA shows the noise
// (flat on the RTA's tenth-of-an-octave bands) shaped by roomCurve and by
// the main EQ, so an EQ made from it flattens it, as in a real room.

// roomCurve is the room and PA response the measurement mic hears: a low
// end lifted by the room, a 2.8 kHz dip, the highs falling with distance
// (Hz, dB), from a typical small venue.
var roomCurve = [][2]float64{
	{20, -10}, {40, -4}, {63, 5}, {100, 6}, {160, 3}, {250, 3}, {400, 0},
	{1000, 0}, {2000, -1}, {2800, -4}, {4000, -2}, {8000, -4}, {12000, -8},
	{16000, -12}, {20000, -18},
}

// curveAt interpolates a (Hz, dB) curve on a log frequency axis, holding its
// ends.
func curveAt(c [][2]float64, f float64) float64 {
	if f <= c[0][0] {
		return c[0][1]
	}
	for i := 1; i < len(c); i++ {
		if f <= c[i][0] {
			t := math.Log(f/c[i-1][0]) / math.Log(c[i][0]/c[i-1][0])
			return c[i-1][1] + t*(c[i][1]-c[i-1][1])
		}
	}
	return c[len(c)-1][1]
}

// pinkToMain tells whether the oscillator plays pink noise into the main
// L/R (destinations L, R or L+R), and at what level (dBFS).
func pinkToMain(r reader) (float64, bool) {
	if !r.on("/-stat/osc/on") || r.int("/config/osc/type") != 1 {
		return 0, false
	}
	if d := r.int("/config/osc/dest"); d < 16 || d > 18 {
		return 0, false
	}
	return r.num("/config/osc/level"), true
}

// roomBands is what the measurement mic's RTA shows of the pink noise, in
// dB per band, or nil when no pink noise plays: the noise level per band,
// the room, the main EQ, and a little movement.
func (s *Server) roomBands(r reader, t float64) []float64 {
	level, ok := pinkToMain(r)
	if !ok {
		return nil
	}
	var eq []func(float64) float64
	if r.on("/main/st/eq/on") {
		eq = rtaTap{strip: "/main/st", eq: true}.filters(r)
	}
	out := make([]float64, rtaBands)
	for i := range out {
		f := rtaFreq(i)
		db := level - 6 + curveAt(roomCurve, f) + 0.7*math.Sin(t*3.1+float64(i)*1.7)
		for _, g := range eq {
			db += g(f)
		}
		out[i] = db
	}
	return out
}
