package guided

import (
	"os"
	"strings"
	"testing"
)

const file = "../../web/src/data/soundcheck-presets.json"

func TestPresetsFile(t *testing.T) {
	f, err := os.Open(file)
	if err != nil {
		t.Fatal(err)
	}
	defer f.Close()
	p, err := Read(f)
	if err != nil {
		t.Fatal(err)
	}
	if len(p.Instruments) == 0 || len(p.Mics) == 0 {
		t.Fatalf("%d instruments, %d mics", len(p.Instruments), len(p.Mics))
	}
}

func TestPresetsRefused(t *testing.T) {
	src, err := os.ReadFile(file)
	if err != nil {
		t.Fatal(err)
	}
	for name, c := range map[string]struct{ from, to, want string }{
		"unknown field": {`"targetPeakDbfs"`, `"targetPeak"`, "unknown field"},
		"unknown mic":   {`"mostUsedMics": ["beta91a"`, `"mostUsedMics": ["beta91"`, "is no mic"},
		"ratio":         {`"ratio": "4.0"`, `"ratio": "4"`, "ratio"},
		"broken":        {`"about": [`, `"about": `, "presets:"},
	} {
		if !strings.Contains(string(src), c.from) {
			t.Fatalf("%s: %s not in the file", name, c.from)
		}
		_, err := Read(strings.NewReader(strings.Replace(string(src), c.from, c.to, 1)))
		if err == nil || !strings.Contains(err.Error(), c.want) {
			t.Errorf("%s: %v, want %q", name, err, c.want)
		}
	}
}
