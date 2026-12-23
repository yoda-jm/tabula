package state

import (
	"testing"

	"github.com/yoda-jm/tabula/pkg/osc"
	"github.com/yoda-jm/tabula/pkg/schema"
)

// Lines of a real M32C at a show (its style name left out).
func TestApplyReportM32C(t *testing.T) {
	st := New(schema.Build("M32C"))
	for _, line := range []string{
		`/-prefs "" 80 50 100 50 ON 44K1 INT ON ON ON ON OFF OFF OFF %0000 OFF SCENES 24h OFF OFF NORM "M32C-0A-EB-1A" USB 0 ""`,
		"/-stat LR 70 0 OFF 0 0 OFF OFF 0 ON OFF ON OFF BAR BAR OFF OFF 146 6 ON OFF 0\n/-stat 3",
	} {
		if _, err := st.ApplyReport(line, "console"); err != nil {
			t.Errorf("%s: %v", line, err)
		}
	}
	for addr, want := range map[string]int32{
		"/-prefs/clockrate":    1,
		"/-prefs/show_control": 1,
		"/-stat/selidx":        70,
		"/-stat/lock":          0,
		"/-stat/usbmounted":    1,
		"/-stat/rtasource":     146,
		"/-stat/xcardtype":     6,
		"/-stat/dcaspill":      3,
	} {
		if v, _, err := st.Get(addr); err != nil || v.Int != want {
			t.Errorf("%s = %v (%v), want %d", addr, v, err, want)
		}
	}
	if v, _, _ := st.Get("/-prefs/name"); v.Str != "M32C-0A-EB-1A" {
		t.Errorf("name %q", v.Str)
	}
}

// Several fader positions print as the same dB: reading the text back is no
// change, and keeps the exact position. Another dB value is one.
func TestApplyReportRounding(t *testing.T) {
	st := New(schema.Build("M32C"))
	l := st.Schema().Leaf("/ch/01/mix/fader")
	for i := 0; i <= 1023; i++ {
		st.Set(l.Addr, osc.Float(float32(i)/1023), "test")
		before, _, _ := st.Get(l.Addr)
		ch, err := st.ApplyReport(st.NodeLine(l.Node), "console, read back")
		if after, _, _ := st.Get(l.Addr); err != nil || len(ch) != 0 || !after.Equal(before) {
			t.Fatalf("step %d: %v %v, %v then %v", i, ch, err, before, after)
		}
	}
	if ch, err := st.ApplyReport("/ch/01/mix OFF -7.2", "console, read back"); err != nil || len(ch) != 1 {
		t.Errorf("a real change: %v %v", ch, err)
	}
}
