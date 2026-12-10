package emu

import (
	"fmt"
	"math"
	"strconv"
	"strings"
)

// A Feedback makes a bus ring, for trying a ring-out: a wedge whose loop
// (wedge, room, mic) gains Margin dB more than unity at Freq. The bus EQ
// counts in the loop: a cut deep enough at Freq stops it, and so does
// muting the bus. While it rings, the bus's RTA shows the tone as a real
// one does: nearly all of its energy in one tenth of an octave, well above
// the rest of the spectrum.
type Feedback struct {
	Bus    int     // 1-16
	Freq   float64 // Hz
	Margin float64 // dB above unity loop gain, with the bus EQ flat
}

// feedbackLevel is where a ringing tone settles, in dBFS: feedback grows
// until something limits it.
const feedbackLevel = -8

// ParseFeedback reads "bus:freq[:margin]" items separated by commas, as
// "1:2500" or "1:2500:4,1:630:8". The margin defaults to 4 dB.
func ParseFeedback(s string) ([]Feedback, error) {
	var out []Feedback
	for _, item := range strings.Split(s, ",") {
		item = strings.TrimSpace(item)
		if item == "" {
			continue
		}
		parts := strings.Split(item, ":")
		if len(parts) < 2 || len(parts) > 3 {
			return nil, fmt.Errorf("feedback %q: want bus:freq[:margin]", item)
		}
		bus, err := strconv.Atoi(parts[0])
		if err != nil || bus < 1 || bus > 16 {
			return nil, fmt.Errorf("feedback %q: bus 1-16", item)
		}
		freq, err := strconv.ParseFloat(parts[1], 64)
		if err != nil || freq < 20 || freq > 20000 {
			return nil, fmt.Errorf("feedback %q: frequency 20-20000 Hz", item)
		}
		fb := Feedback{Bus: bus, Freq: freq, Margin: 4}
		if len(parts) == 3 {
			if fb.Margin, err = strconv.ParseFloat(parts[2], 64); err != nil {
				return nil, fmt.Errorf("feedback %q: margin in dB", item)
			}
		}
		out = append(out, fb)
	}
	return out, nil
}

// ringing returns the tones bus n (1-16) rings with now: the frequencies
// whose loop gain, with the bus EQ, is above unity. None when the bus is
// muted or silent.
func (s *Server) ringing(r reader, n int, level float64) []float64 {
	path := fmt.Sprintf("/bus/%02d", n)
	if level <= 0 || !r.on(path+"/mix/on") {
		return nil
	}
	eq := rtaTap{strip: path, eq: true}.filters(r)
	var out []float64
	for _, fb := range s.cfg.Feedback {
		if fb.Bus != n {
			continue
		}
		m := fb.Margin
		for _, g := range eq {
			m += g(fb.Freq)
		}
		if m > 0 {
			out = append(out, fb.Freq)
		}
	}
	return out
}

// toneInBand is the share (dB) of a tone at f that band i of the RTA shows:
// 0 dB in the band it falls in, falling steeply away from it, as through the
// analyser's tenth-of-an-octave filters.
func toneInBand(f float64, i int) float64 {
	d := math.Abs(10*math.Log2(f/1250) + 60 - float64(i)) // distance in bands
	return -30 * d * d
}

// addPower sums two levels in dB as powers.
func addPower(a, b float64) float64 {
	return 10 * math.Log10(math.Pow(10, a/10)+math.Pow(10, b/10))
}
