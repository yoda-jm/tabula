package osc

import (
	"bytes"
	"testing"
)

// Any packet of the network is parsed: it gives a message or an error, and a
// message written back reads the same.
func FuzzParse(f *testing.F) {
	f.Add([]byte("/info\x00\x00\x00"))
	f.Add([]byte("#bundle\x00"))
	f.Add([]byte("/x\x00\x00,i\x00\x00\x00\x01"))
	f.Add(NewMessage("/ch/01/mix/fader", Float(0.75)).Bytes())
	f.Add(NewMessage("/meters/1", Int(-7), Float(0.25), String("abc"), Blob([]byte{1, 2, 3, 4, 5})).Bytes())
	f.Fuzz(func(t *testing.T, b []byte) {
		m, err := Parse(b)
		if err != nil {
			return
		}
		out := m.Bytes()
		again, err := Parse(out)
		if err != nil {
			t.Fatalf("%q written back as %q: %v", b, out, err)
		}
		if !bytes.Equal(again.Bytes(), out) {
			t.Fatalf("%q: written %q, then %q", b, out, again.Bytes())
		}
	})
}
