package webapi

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/yoda-jm/tabula/pkg/console"
	"github.com/yoda-jm/tabula/pkg/osc"
)

func TestUndoAndStripCopy(t *testing.T) {
	emuSrv, emuAddr := startEmu(t)
	api := New(quiet)
	ts := httptest.NewServer(api.Handler(http.NotFoundHandler()))
	defer ts.Close()
	post(t, ts.URL+"/api/connect", `{"addr":"`+emuAddr+`"}`)
	connected(t, ts.URL)
	console := emuSrv.Store()
	line := func(path string) string { return console.NodeLine(console.Schema().Node(path)) }
	var u undoView
	undo := func(want int) {
		t.Helper()
		if code := post(t, ts.URL+"/api/undo", ``); code != want {
			t.Fatalf("undo: %d, want %d", code, want)
		}
		getJSON(t, ts.URL+"/api/undo", &u)
	}

	if code := post(t, ts.URL+"/api/undo", ``); code != http.StatusForbidden {
		t.Errorf("unarmed undo: %d", code)
	}
	post(t, ts.URL+"/api/arm", `{"armed":true}`)
	undo(http.StatusConflict) // nothing yet

	// a fader dragged is one step; another parameter is another
	fader, name := line("/ch/01/mix"), line("/ch/02/config")
	for _, db := range []string{"-20", "-12", "-3"} {
		post(t, ts.URL+"/api/set", `{"addr":"/ch/01/mix/fader","text":"`+db+`"}`)
	}
	post(t, ts.URL+"/api/set", `{"addr":"/ch/02/config/name","text":"Changed"}`)
	getJSON(t, ts.URL+"/api/undo", &u)
	if u.Count != 2 || !strings.HasPrefix(u.What, "/ch/02/config/name (was ") {
		t.Fatalf("steps: %+v", u)
	}
	undo(http.StatusOK)
	if got := line("/ch/02/config"); got != name || u.Count != 1 || !strings.HasPrefix(u.What, "/ch/01/mix/fader (was ") {
		t.Errorf("after one undo: %q (want %q), %+v", got, name, u)
	}
	undo(http.StatusOK)
	if got := line("/ch/01/mix"); got != fader || u.Count != 0 {
		t.Errorf("after two: %q (want %q), %+v", got, fader, u)
	}

	// changed since by someone else (a musician's own mix): not undone,
	// their change stays, and the step before it is still there
	g, _ := addConnected(api, "Zoe", RoleMusician, 3)
	post(t, ts.URL+"/api/set", `{"addr":"/ch/04/mix/fader","text":"-30"}`)
	post(t, ts.URL+"/api/set", `{"addr":"/ch/01/mix/03/level","text":"-20"}`)
	req, _ := http.NewRequest("POST", ts.URL+"/api/set", strings.NewReader(`{"addr":"/ch/01/mix/03/level","text":"-5"}`))
	req.AddCookie(&http.Cookie{Name: accessCookie, Value: g.Token})
	if resp, err := http.DefaultClient.Do(req); err != nil || resp.StatusCode != http.StatusNoContent {
		t.Fatalf("musician: %v %v", resp, err)
	}
	resp, err := http.Post(ts.URL+"/api/undo", "application/json", nil)
	if err != nil {
		t.Fatal(err)
	}
	var refused map[string]string
	json.NewDecoder(resp.Body).Decode(&refused)
	resp.Body.Close()
	getJSON(t, ts.URL+"/api/undo", &u)
	if resp.StatusCode != http.StatusConflict || !strings.HasSuffix(refused["error"], "has changed since (now -5.0)") ||
		!strings.Contains(line("/ch/01/mix/03"), " -5.0 ") || u.Count != 1 || !strings.HasPrefix(u.What, "/ch/04/mix/fader (was ") {
		t.Errorf("undo of a parameter changed since: %d %v, %q, %+v", resp.StatusCode, refused, line("/ch/01/mix/03"), u)
	}
	undo(http.StatusOK)
	if u.Count != 0 {
		t.Errorf("after the step before: %+v", u)
	}

	// a channel's EQ to two others, then undone
	eqs := []string{"/eq", "/eq/1", "/eq/2", "/eq/3", "/eq/4"}
	before := map[string]string{}
	for _, ch := range []string{"/ch/02", "/ch/03"} {
		for _, e := range eqs {
			before[ch+e] = line(ch + e)
		}
	}
	post(t, ts.URL+"/api/set", `{"addr":"/ch/01/eq/2/g","text":"4.5"}`) // so that the copy changes something
	resp, err = http.Post(ts.URL+"/api/strips/copy", "application/json",
		strings.NewReader(`{"from":"/ch/01","to":["/ch/02","/ch/03"],"sections":["eq"]}`))
	if err != nil || resp.StatusCode != http.StatusOK {
		var e map[string]string
		decode(t, resp, &e)
		t.Fatalf("copy: %v %v", err, e)
	}
	resp.Body.Close()
	for _, ch := range []string{"/ch/02", "/ch/03"} {
		for _, e := range eqs {
			if got, want := line(ch+e), ch+strings.TrimPrefix(line("/ch/01"+e), "/ch/01"); got != want {
				t.Errorf("copied %s: %q, want %q", ch+e, got, want)
			}
		}
	}
	getJSON(t, ts.URL+"/api/undo", &u)
	if u.Count != 2 || u.What != "copy of /ch/01 (eq) to /ch/02, /ch/03" {
		t.Errorf("copy step: %+v", u)
	}
	undo(http.StatusOK)
	for path, want := range before {
		if got := line(path); got != want {
			t.Errorf("undone %s: %q, want %q", path, got, want)
		}
	}

	for body, want := range map[string]int{
		`{"from":"/main/st","to":["/main/m"],"sections":["eq"]}`:      http.StatusBadRequest,
		`{"from":"/ch/01","to":["/bus/01"],"sections":["eq"]}`:        http.StatusBadRequest,
		`{"from":"/ch/01","to":["/ch/01"],"sections":["eq"]}`:         http.StatusBadRequest,
		`{"from":"/ch/01","to":["/ch/02"],"sections":["name"]}`:       http.StatusBadRequest,
		`{"from":"/ch/01","to":[],"sections":["eq"]}`:                 http.StatusBadRequest,
		`{"from":"/fxrtn/01","to":["/fxrtn/02"],"sections":["gate"]}`: http.StatusBadRequest, // no gate on an FX return
	} {
		if code := post(t, ts.URL+"/api/strips/copy", body); code != want {
			t.Errorf("%s: %d, want %d", body, code, want)
		}
	}
	post(t, ts.URL+"/api/arm", `{"armed":false}`)
	if code := post(t, ts.URL+"/api/strips/copy", `{"from":"/ch/01","to":["/ch/02"],"sections":["eq"]}`); code != http.StatusForbidden {
		t.Errorf("unarmed copy: %d", code)
	}
}

func TestRedo(t *testing.T) {
	emuSrv, emuAddr := startEmu(t)
	api := New(quiet)
	ts := httptest.NewServer(api.Handler(http.NotFoundHandler()))
	defer ts.Close()
	post(t, ts.URL+"/api/connect", `{"addr":"`+emuAddr+`"}`)
	connected(t, ts.URL)
	console := emuSrv.Store()
	line := func(path string) string { return console.NodeLine(console.Schema().Node(path)) }
	set := func(addr, text string) {
		t.Helper()
		if code := post(t, ts.URL+"/api/set", `{"addr":"`+addr+`","text":"`+text+`"}`); code != http.StatusNoContent {
			t.Fatalf("set %s: %d", addr, code)
		}
	}
	var u undoView
	do := func(verb string, want int) {
		t.Helper()
		if code := post(t, ts.URL+"/api/"+verb, ``); code != want {
			t.Fatalf("%s: %d, want %d", verb, code, want)
		}
		getJSON(t, ts.URL+"/api/undo", &u)
	}
	counts := func(undo, redo int) {
		t.Helper()
		if u.Count != undo || u.RedoCount != redo {
			t.Fatalf("steps: %+v, want %d to undo, %d to redo", u, undo, redo)
		}
	}

	do("redo", http.StatusForbidden) // not armed
	post(t, ts.URL+"/api/arm", `{"armed":true}`)
	do("redo", http.StatusConflict) // nothing yet

	// two changes undone, then done again in their order, as often as wanted
	mix, name := line("/ch/01/mix"), line("/ch/02/config")
	set("/ch/01/mix/fader", "-20")
	set("/ch/01/mix/fader", "-3")
	set("/ch/02/config/name", "Changed")
	mix2 := line("/ch/01/mix")
	for range 2 {
		do("undo", http.StatusOK)
		do("undo", http.StatusOK)
		counts(0, 2)
		if line("/ch/01/mix") != mix || line("/ch/02/config") != name || u.Redo != "/ch/01/mix/fader (to -3.0)" {
			t.Errorf("undone: %q %q %+v", line("/ch/01/mix"), line("/ch/02/config"), u)
		}
		do("redo", http.StatusOK)
		counts(1, 1)
		if line("/ch/01/mix") != mix2 || line("/ch/02/config") != name || !strings.HasPrefix(u.What, "/ch/01/mix/fader (was ") {
			t.Errorf("one redone: %q %q %+v", line("/ch/01/mix"), line("/ch/02/config"), u)
		}
		do("redo", http.StatusOK)
		counts(2, 0)
		if !strings.Contains(line("/ch/02/config"), `"Changed"`) {
			t.Errorf("both redone: %q", line("/ch/02/config"))
		}
	}

	// a new change leaves nothing to redo
	do("undo", http.StatusOK)
	set("/ch/05/mix/fader", "-15")
	do("redo", http.StatusConflict)
	counts(2, 0)

	// changed since the undo by a musician: not redone, theirs stays, and
	// the other undone step is still there
	set("/ch/04/mix/fader", "-30")
	set("/ch/01/mix/03/level", "-20")
	do("undo", http.StatusOK)
	do("undo", http.StatusOK)
	do("redo", http.StatusOK) // the fader; the level is next
	do("undo", http.StatusOK)
	do("redo", http.StatusOK)
	g, _ := addConnected(api, "Zoe", RoleMusician, 3)
	req, _ := http.NewRequest("POST", ts.URL+"/api/set", strings.NewReader(`{"addr":"/ch/01/mix/03/level","text":"-5"}`))
	req.AddCookie(&http.Cookie{Name: accessCookie, Value: g.Token})
	resp, err := http.DefaultClient.Do(req)
	if err != nil || resp.StatusCode != http.StatusNoContent {
		t.Fatalf("musician: %v %v", resp, err)
	}
	resp.Body.Close()
	do("undo", http.StatusOK) // the fader again: two to redo, the level last
	counts(2, 2)
	do("redo", http.StatusOK)
	resp, err = http.Post(ts.URL+"/api/redo", "application/json", nil)
	if err != nil {
		t.Fatal(err)
	}
	var refused map[string]string
	json.NewDecoder(resp.Body).Decode(&refused)
	resp.Body.Close()
	getJSON(t, ts.URL+"/api/undo", &u)
	if resp.StatusCode != http.StatusConflict || refused["error"] != "not redone: /ch/01/mix/03/level (to -20.0) has changed since (now -5.0)" ||
		!strings.Contains(line("/ch/01/mix/03"), " -5.0 ") {
		t.Errorf("redo of a parameter changed since: %d %v, %q", resp.StatusCode, refused, line("/ch/01/mix/03"))
	}
	counts(3, 0)

	// a strip copied is redone whole
	set("/ch/01/eq/2/g", "4.5")
	was := line("/ch/02/eq/2")
	if code := post(t, ts.URL+"/api/strips/copy", `{"from":"/ch/01","to":["/ch/02","/ch/03"],"sections":["eq"]}`); code != http.StatusOK {
		t.Fatalf("copy: %d", code)
	}
	copied := []string{line("/ch/02/eq/2"), line("/ch/03/eq/2")}
	do("undo", http.StatusOK)
	if line("/ch/02/eq/2") != was || u.Redo != "copy of /ch/01 (eq) to /ch/02, /ch/03" {
		t.Errorf("copy undone: %q %+v", line("/ch/02/eq/2"), u)
	}
	do("redo", http.StatusOK)
	if line("/ch/02/eq/2") != copied[0] || line("/ch/03/eq/2") != copied[1] {
		t.Errorf("copy redone: %q %q", line("/ch/02/eq/2"), line("/ch/03/eq/2"))
	}
}

// A console that rounds a "/" command's text one fader position away tells
// it when it is read back: Undo and Redo still go. Two positions away, or
// changed on the console itself, it is someone's change.
func TestUndoRedoConsoleRounding(t *testing.T) {
	_, emuAddr := startEmu(t)
	api := New(quiet)
	ts := httptest.NewServer(api.Handler(http.NotFoundHandler()))
	defer ts.Close()
	post(t, ts.URL+"/api/connect", `{"addr":"`+emuAddr+`"}`)
	connected(t, ts.URL)
	post(t, ts.URL+"/api/arm", `{"armed":true}`)
	mirror := api.mirror
	// off moves a parameter of the mirror by steps positions of size 1/last
	off := func(addr string, steps, last int, origin string) {
		t.Helper()
		v, _, err := mirror.Get(addr)
		if err != nil {
			t.Fatal(err)
		}
		if ok, err := mirror.Set(addr, osc.Float(v.Float+float32(steps)/float32(last)), origin); !ok || err != nil {
			t.Fatalf("%s: %v %v", addr, ok, err)
		}
	}
	do := func(verb string, want int) {
		t.Helper()
		if code := post(t, ts.URL+"/api/"+verb, ``); code != want {
			t.Fatalf("%s: %d, want %d", verb, code, want)
		}
	}
	const fader, gain = "/ch/01/mix/fader", "/ch/02/eq/2/g"

	post(t, ts.URL+"/api/set", `{"addr":"`+fader+`","text":"-3"}`)
	off(fader, 2, 1023, console.OriginReadback) // two positions: a change lost on the network
	do("undo", http.StatusConflict)

	post(t, ts.URL+"/api/set", `{"addr":"`+fader+`","text":"-20"}`)
	off(fader, 2, 1023, "console")
	do("undo", http.StatusConflict)

	post(t, ts.URL+"/api/set", `{"addr":"`+fader+`","text":"-12"}`)
	for range 2 {
		off(fader, 1, 1023, console.OriginReadback)
		do("undo", http.StatusOK)
		off(fader, -1, 1023, console.OriginReadback)
		do("redo", http.StatusOK)
		if v := mirror.LeafLine(mirror.Schema().Leaf(fader)); v != fader+" -12.0" {
			t.Errorf("redone: %q", v)
		}
	}

	// the same in the lines of a copied strip
	post(t, ts.URL+"/api/set", `{"addr":"/ch/01/eq/2/g","text":"4.5"}`)
	if code := post(t, ts.URL+"/api/strips/copy", `{"from":"/ch/01","to":["/ch/02"],"sections":["eq"]}`); code != http.StatusOK {
		t.Fatalf("copy: %d", code)
	}
	off(gain, 1, 120, console.OriginReadback)
	do("undo", http.StatusOK)
	off(gain, 1, 120, console.OriginReadback)
	do("redo", http.StatusOK)
	off(gain, 1, 120, "console") // moved on the console: theirs
	do("undo", http.StatusConflict)
}
