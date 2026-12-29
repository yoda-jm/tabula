package scene

import (
	"bytes"
	"strings"
	"testing"

	"github.com/yoda-jm/tabula/pkg/schema"
	"github.com/yoda-jm/tabula/pkg/state"
)

// Whatever a scene file holds, the scene it leaves is written as a file that
// gives the same scene. Its lines are not all free of errors: the text of an
// effect that did not parse is kept, and reported again.
func FuzzLoad(f *testing.F) {
	f.Add("#4.0# \"Demo\" \"\" %000000000 1\n/ch/01/config \"Kick\" 3 RD 1\n/ch/01/mix ON  -5.0 ON +0 OFF   -oo\n")
	f.Add("/fx/1 HALL\r\n/fx/1/par 50 2.50 80\r\n")
	f.Add("not a node\n/nowhere 1\n\n/ch/01/config \"no end\n")
	sch := schema.Build("M32C")
	f.Fuzz(func(t *testing.T, text string) {
		st := state.New(sch)
		Load(strings.NewReader(text), st, "fuzz")
		var first, second bytes.Buffer
		if err := Write(&first, st, Header("a", "")); err != nil {
			t.Fatal(err)
		}
		st = state.New(sch)
		header, _ := Load(bytes.NewReader(first.Bytes()), st, "fuzz")
		if err := Write(&second, st, header); err != nil {
			t.Fatal(err)
		}
		if !bytes.Equal(first.Bytes(), second.Bytes()) {
			a, b := strings.Split(first.String(), "\n"), strings.Split(second.String(), "\n")
			for i := range min(len(a), len(b)) {
				if a[i] != b[i] {
					t.Fatalf("%q: written %q, then %q", text, a[i], b[i])
				}
			}
			t.Fatalf("%q: written on %d lines, then %d", text, len(a), len(b))
		}
	})
}
