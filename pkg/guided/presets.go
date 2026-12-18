// Package guided reads the guided soundcheck's presets
// (web/src/data/soundcheck-presets.json, explained in
// docs/soundcheck-presets.md) and checks them: a field the file does not
// know, an id that refers to nothing, a value the console has no setting
// for. The web app reads the same file; this package keeps a mistyped edit
// from reaching it.
package guided

import (
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"slices"
)

// Presets is the whole file.
type Presets struct {
	About                []string               `json:"about"`
	Instruments          []Instrument           `json:"instruments"`
	RecogniseInstruments []InstrumentRecogniser `json:"recogniseInstruments"`
	Mics                 []Mic                  `json:"mics"`
	Compressors          map[string]Compressor  `json:"compressors"`
	Gates                map[string]Gate        `json:"gates"`
	Toms                 []Tom                  `json:"toms"`
	Buses                []Bus                  `json:"buses"`
}

// Recognise is how a channel name is recognised: Contains anywhere in it
// ("a+b": both, b after a), Words only as a word of their own.
type Recognise struct {
	Contains []string `json:"contains"`
	Words    []string `json:"words"`
}

// Instrument is one instrument's starting points.
type Instrument struct {
	ID             string             `json:"id"`
	Name           string             `json:"name"`
	TargetPeakDBFS float64            `json:"targetPeakDbfs"`
	Say            Say                `json:"say"`
	MostUsedMics   []string           `json:"mostUsedMics"`
	Filters        map[string]Filters `json:"filters"`
	Moves          []Move             `json:"moves"`
	Gate           string             `json:"gate"`
	Compressor     string             `json:"compressor"`
	DynamicsWhy    string             `json:"dynamicsWhy"`
}

// Say is what each screen of the soundcheck says for the instrument.
type Say struct {
	LineCheck string `json:"lineCheck"`
	Gain      string `json:"gain"`
	EQ        string `json:"eq"`
	Dynamics  string `json:"dynamics"`
}

// Filters are the low and high cut, 0 for none.
type Filters struct {
	LowCutHz  float64 `json:"lowCutHz"`
	HighCutHz float64 `json:"highCutHz"`
}

// Move is a starting EQ move.
type Move struct {
	Source string  `json:"source"`
	GainDB float64 `json:"gainDb"`
	FreqHz float64 `json:"freqHz"`
	Q      float64 `json:"q"`
	Tag    string  `json:"tag"`
	Why    string  `json:"why"`
}

// InstrumentRecogniser recognises an instrument from a channel name.
type InstrumentRecogniser struct {
	Instrument string `json:"instrument"`
	Recognise
}

// Mic is a mic or a DI.
type Mic struct {
	ID          string    `json:"id"`
	Name        string    `json:"name"`
	Type        string    `json:"type"`
	Phantom     bool      `json:"phantom"`
	StartGainDB float64   `json:"startGainDb"`
	AlreadyDoes []string  `json:"alreadyDoes"`
	Switches    []Switch  `json:"switches"`
	Recognise   Recognise `json:"recognise"`
	Note        string    `json:"note"`
	Source      string    `json:"source"`
}

// Switch is a switch on a mic, and the moves it does.
type Switch struct {
	ID     string   `json:"id"`
	Label  string   `json:"label"`
	Does   []string `json:"does"`
	Advice string   `json:"advice"`
}

// Compressor is a channel or bus compressor.
type Compressor struct {
	Ratio       string  `json:"ratio"`
	ThresholdDB float64 `json:"thresholdDb"`
	AttackMs    float64 `json:"attackMs"`
	ReleaseMs   float64 `json:"releaseMs"`
	Detector    string  `json:"detector"`
	Knee        float64 `json:"knee"`
}

// Gate is a channel gate and its key filter.
type Gate struct {
	ThresholdDB float64 `json:"thresholdDb"`
	RangeDB     float64 `json:"rangeDb"`
	AttackMs    float64 `json:"attackMs"`
	HoldMs      float64 `json:"holdMs"`
	ReleaseMs   float64 `json:"releaseMs"`
	KeyFilter   string  `json:"keyFilter"`
	KeyFreqHz   float64 `json:"keyFreqHz"`
}

// Tom is a tom's gate key and low cut, from the smallest to the floor.
type Tom struct {
	Tom       string  `json:"tom"`
	KeyFreqHz float64 `json:"keyFreqHz"`
	LowCutHz  float64 `json:"lowCutHz"`
}

// Bus is a bus recognised from its name, and its compressor.
type Bus struct {
	Role       string `json:"role"`
	Compressor string `json:"compressor"`
	Recognise
}

// The values the console and the soundcheck know.
var (
	Tags       = []string{"weight", "scoop", "click", "body", "box", "presence", "proximity", "snares", "attack", "clang", "mud", "definition", "boom"}
	Ratios     = []string{"1.1", "1.3", "1.5", "2.0", "2.5", "3.0", "4.0", "5.0", "7.0", "10", "20", "100"}
	KeyFilters = []string{"LC6", "LC12", "HC6", "HC12", "1.0", "2.0", "3.0", "5.0", "10.0"}
	MicTypes   = []string{"dynamic", "condenser", "boundary", "di"}
	Detectors  = []string{"PEAK", "RMS"}
	BusRoles   = []string{"iem", "drums", "bass"}
)

// Read decodes the presets and checks them. A field the file does not
// know is an error, so a misspelt name is not silently ignored.
func Read(r io.Reader) (*Presets, error) {
	dec := json.NewDecoder(r)
	dec.DisallowUnknownFields()
	var p Presets
	if err := dec.Decode(&p); err != nil {
		return nil, fmt.Errorf("presets: %w", err)
	}
	if dec.More() {
		return nil, errors.New("presets: data after the end of the file")
	}
	if err := p.Check(); err != nil {
		return nil, err
	}
	return &p, nil
}

// Check reports every id that refers to nothing and every value out of
// what the console knows, joined.
func (p *Presets) Check() error {
	var errs []error
	bad := func(format string, a ...any) { errs = append(errs, fmt.Errorf("presets: "+format, a...)) }
	oneOf := func(what, v string, in []string) {
		if !slices.Contains(in, v) {
			bad("%s %q is none of %v", what, v, in)
		}
	}
	instruments := map[string]bool{}
	for _, i := range p.Instruments {
		if i.ID == "" || instruments[i.ID] {
			bad("instrument id %q empty or twice", i.ID)
		}
		instruments[i.ID] = true
	}
	if !instruments["other"] {
		bad(`no instrument "other", for the names recognised as nothing`)
	}
	mics := map[string]bool{}
	for _, m := range p.Mics {
		if m.ID == "" || m.ID == "mic" || m.ID == "di" || mics[m.ID] {
			bad("mic id %q empty, reserved or twice", m.ID)
		}
		mics[m.ID] = true
		oneOf("mic "+m.ID+" type", m.Type, MicTypes)
		for _, t := range m.AlreadyDoes {
			oneOf("mic "+m.ID+" alreadyDoes", t, Tags)
		}
		for _, s := range m.Switches {
			for _, t := range s.Does {
				oneOf("mic "+m.ID+" switch "+s.ID, t, Tags)
			}
		}
	}
	for _, i := range p.Instruments {
		for _, id := range i.MostUsedMics {
			if !mics[id] {
				bad("instrument %s: mostUsedMics %q is no mic", i.ID, id)
			}
		}
		if _, ok := i.Filters["mic"]; !ok {
			bad("instrument %s: no mic filters", i.ID)
		}
		for s := range i.Filters {
			oneOf("instrument "+i.ID+" filters", s, []string{"mic", "di"})
		}
		for _, m := range i.Moves {
			if m.Source != "mic" && m.Source != "di" && !mics[m.Source] {
				bad("instrument %s: move source %q is neither mic, di nor a mic id", i.ID, m.Source)
			}
			if m.Source == "di" && i.Filters["di"] == (Filters{}) {
				bad("instrument %s: a di move but no di filters", i.ID)
			}
			if m.GainDB < -3 || m.GainDB > 3 {
				bad("instrument %s: move at %g Hz of %g dB, more than 3 dB", i.ID, m.FreqHz, m.GainDB)
			}
			if m.FreqHz < 20 || m.FreqHz > 20000 || m.Q <= 0 {
				bad("instrument %s: move at %g Hz, Q %g", i.ID, m.FreqHz, m.Q)
			}
			oneOf("instrument "+i.ID+" move tag", m.Tag, Tags)
		}
		if _, ok := p.Gates[i.Gate]; i.Gate != "" && !ok {
			bad("instrument %s: gate %q is no gate", i.ID, i.Gate)
		}
		if _, ok := p.Compressors[i.Compressor]; i.Compressor != "" && !ok {
			bad("instrument %s: compressor %q is no compressor", i.ID, i.Compressor)
		}
	}
	for _, r := range p.RecogniseInstruments {
		if !instruments[r.Instrument] {
			bad("recogniseInstruments: %q is no instrument", r.Instrument)
		}
	}
	for id, c := range p.Compressors {
		oneOf("compressor "+id+" ratio", c.Ratio, Ratios)
		oneOf("compressor "+id+" detector", c.Detector, Detectors)
	}
	for id, g := range p.Gates {
		if g.KeyFilter != "" {
			oneOf("gate "+id+" keyFilter", g.KeyFilter, KeyFilters)
		}
	}
	if len(p.Toms) < 2 || p.Toms[len(p.Toms)-1].Tom != "floor" {
		bad("toms: at least one rack tom, then the floor tom last")
	}
	for _, b := range p.Buses {
		oneOf("bus role", b.Role, BusRoles)
		if _, ok := p.Compressors[b.Compressor]; !ok {
			bad("bus %s: compressor %q is no compressor", b.Role, b.Compressor)
		}
	}
	return errors.Join(errs...)
}
