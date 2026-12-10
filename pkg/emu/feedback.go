package emu

import (
	"fmt"
	"math"
	"strconv"
	"strings"
)

// A Feedback makes a bus or the main L/R ring, for trying a ring-out: a
// loop (speaker, room, mic) that gains Margin dB more than unity at Freq
// (for the main, with the mic's fader at 0 dB: the fader counts).
// The EQ of the bus or main counts in the loop, and the mic's channel EQ
// when Channel is given: a cut deep enough at Freq on either stops it, and
// so does muting either. While it rings, the RTA of the bus or main shows
// the tone as a real one does: nearly all of its energy in one tenth of an
// octave, well above the rest of the spectrum.
type Feedback struct {
	Bus     int     // 1-16, or 0 for the main L/R
	Freq    float64 // Hz
	Margin  float64 // dB above unity loop gain, with the EQs flat
	Channel int     // the mic's channel, 1-32, or 0
}

// feedbackLevel is where a ringing tone settles, in dBFS: feedback grows
// until something limits it.
const feedbackLevel = -8

// ParseFeedback reads "bus:freq[:margin[:channel]]" items separated by
// commas, as "1:2500" or "1:2500:4,main:3150:3:12"; bus is 1-16, or "main"
// for the main L/R. The margin defaults to 4 dB.
func ParseFeedback(s string) ([]Feedback, error) {
	var out []Feedback
	for _, item := range strings.Split(s, ",") {
		item = strings.TrimSpace(item)
		if item == "" {
			continue
		}
		parts := strings.Split(item, ":")
		if len(parts) < 2 || len(parts) > 4 {
			return nil, fmt.Errorf("feedback %q: want bus:freq[:margin[:channel]]", item)
		}
		bus, err := strconv.Atoi(parts[0])
		if strings.EqualFold(parts[0], "main") {
			bus, err = 0, nil
		} else if err != nil || bus < 1 || bus > 16 {
			return nil, fmt.Errorf("feedback %q: bus 1-16 or main", item)
		}
		freq, err := strconv.ParseFloat(parts[1], 64)
		if err != nil || freq < 20 || freq > 20000 {
			return nil, fmt.Errorf("feedback %q: frequency 20-20000 Hz", item)
		}
		fb := Feedback{Bus: bus, Freq: freq, Margin: 4}
		if len(parts) >= 3 {
			if fb.Margin, err = strconv.ParseFloat(parts[2], 64); err != nil {
				return nil, fmt.Errorf("feedback %q: margin in dB", item)
			}
		}
		if len(parts) == 4 {
			if fb.Channel, err = strconv.Atoi(parts[3]); err != nil || fb.Channel < 1 || fb.Channel > 32 {
				return nil, fmt.Errorf("feedback %q: channel 1-32", item)
			}
		}
		out = append(out, fb)
	}
	return out, nil
}

// ringing returns the tones bus n (1-16, 0 for the main L/R) rings with
// now: the frequencies whose loop gain, with the EQs, is above unity. None
// when the bus, or the mic's channel, is muted, or the bus is silent.
func (s *Server) ringing(r reader, n int, level float64) []float64 {
	path := "/main/st"
	if n > 0 {
		path = fmt.Sprintf("/bus/%02d", n)
	}
	if level <= 0 || !r.on(path+"/mix/on") {
		return nil
	}
	eq := rtaTap{strip: path, eq: true}.filters(r)
	var out []float64
	for _, fb := range s.cfg.Feedback {
		if fb.Bus != n {
			continue
		}
		loop := eq
		if fb.Channel > 0 {
			ch := fmt.Sprintf("/ch/%02d", fb.Channel)
			if !r.on(ch + "/mix/on") {
				continue
			}
			loop = append(append([]func(float64) float64{}, eq...), rtaTap{strip: ch, eq: true}.filters(r)...)
		}
		m := fb.Margin
		if n == 0 && fb.Channel > 0 {
			// into the PA, the mic's fader is in the loop: raising it makes it ring
			ch := fmt.Sprintf("/ch/%02d", fb.Channel)
			if !r.on(ch + "/mix/st") {
				continue
			}
			m += r.num(ch + "/mix/fader")
		}
		for _, g := range loop {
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
