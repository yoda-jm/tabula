package state

import (
	"testing"

	"github.com/yoda-jm/tabula/pkg/schema"
)

// Any line of a scene file, or text sent to the console, is applied or
// refused, and leaves lines that can be read back.
func FuzzApplyText(f *testing.F) {
	f.Add(`/ch/01/config "Kick drum" 3 RD 1`)
	f.Add(`/ch/01/mix ON  -5.0 ON +0 OFF   -oo`)
	f.Add(`/ch/01/mix/fader 3`)
	f.Add(`/fx/1 HALL`)
	f.Add(`/fx/1/par 50 2.50 80 5k74 1.2 0.0 83 5k74 1.10 25 -12 10`)
	f.Add(`/-show/prepos/current 4`)
	f.Add(`/ch/01/config "no end`)
	sch := schema.Build("M32C")
	f.Fuzz(func(t *testing.T, text string) {
		st := New(sch)
		changes, err := st.ApplyText(text, "fuzz")
		if err != nil {
			return
		}
		for _, c := range changes {
			line := st.NodeLine(c.Leaf.Node)
			if _, err := New(sch).ApplyText(line, "fuzz"); err != nil {
				t.Fatalf("%q gives the line %q, which is refused: %v", text, line, err)
			}
		}
	})
}

// The same for what a console reports.
func FuzzApplyReport(f *testing.F) {
	f.Add("/ch/01/config \"Kick\" 3 RD 1\n")
	f.Add("/ch/01/mix ON  -5.0 ON +0 OFF   -oo\n")
	f.Add("/fx/1/par 50 2.50 80\n")
	sch := schema.Build("M32C")
	f.Fuzz(func(t *testing.T, text string) {
		New(sch).ApplyReport(text, "fuzz")
	})
}
