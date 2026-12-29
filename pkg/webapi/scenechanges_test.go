package webapi

import (
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/yoda-jm/tabula/pkg/osc"
	"github.com/yoda-jm/tabula/pkg/schema"
	"github.com/yoda-jm/tabula/pkg/state"
)

func TestDiffScene(t *testing.T) {
	mirror := state.New(schema.Build("M32C"))
	mirror.ApplyLines([]string{
		`/ch/01/config "Kick" 3 RD 1`,
		"/ch/01/mix/fader -7.2",
		"/fx/1 HALL",
		"/fx/2 HALL",
	}, "test")
	// another position of the fader that reads -7.2 too: no change to tell
	v, _, _ := mirror.Get("/ch/01/mix/fader")
	for d := float32(-2); d <= 2; d++ {
		c := mirror.Clone()
		c.Set("/ch/01/mix/fader", osc.Float(v.Float+d/1023), "test")
		if w, l, _ := c.Get("/ch/01/mix/fader"); !w.Equal(v) && c.LeafLine(l) == mirror.LeafLine(l) {
			mirror = c
			break
		}
	}
	if w, _, _ := mirror.Get("/ch/01/mix/fader"); w.Equal(v) {
		t.Fatal("no second position that reads -7.2")
	}
	was := mirror.NodeLine(mirror.Schema().Node("/ch/01/config"))

	send, skipped, after := planScene(mirror, []string{
		`/ch/01/config "Kick in" 3 RD 1`,
		"/ch/01/mix ON  -7.2",
		"/headamp/000 +0.0 ON",
		"/fx/1 PLAT",         // replaced: its parameters go with it
		"/fx/2/par 50",       // the same effect, one parameter
		"/no/such/node 1",    // unknown
		"/-prefs/ip/addr 10", // no scene setting
	})
	if len(send) != 5 || len(skipped) != 2 {
		t.Errorf("send %q, skipped %q", send, skipped)
	}
	got := map[string]sceneChange{}
	for _, c := range diffScene(mirror, after) {
		got[c.Addr] = c
	}
	for _, want := range []sceneChange{
		{Addr: "/ch/01/config/name", Before: "Kick", After: "Kick in"},
		{Addr: "/ch/01/mix/on", Before: "OFF", After: "ON"},
		{Addr: "/headamp/000/phantom", Before: "OFF", After: "ON"},
		{Addr: "/fx/1/type", Before: "HALL", After: "PLAT"},
	} {
		if got[want.Addr] != want {
			t.Errorf("%s: %+v, want %+v", want.Addr, got[want.Addr], want)
		}
		delete(got, want.Addr)
	}
	par := got["/fx/2/par/01"]
	if par.Label != "Pre Delay" || par.Unit != "ms" || par.After != "50" || len(got) != 1 {
		t.Errorf("the rest: %+v", got)
	}
	if now := mirror.NodeLine(mirror.Schema().Node("/ch/01/config")); now != was {
		t.Errorf("the mirror changed: %s", now)
	}
}

// The preview tells what the load then does, and changes nothing itself.
func TestSceneFileChanges(t *testing.T) {
	emuSrv, emuAddr := startEmu(t)
	dir := t.TempDir()
	vocals, err := os.ReadFile("../../testdata/scenes/vocals.scn")
	if err != nil {
		t.Fatal(err)
	}
	os.WriteFile(filepath.Join(dir, "vocals.scn"), append(vocals, "/no/such/node 1\n"...), 0o644)
	os.WriteFile(filepath.Join(dir, "bad.scn"), []byte("#4.0# \"x\"\n"), 0o644)
	api := New(quiet)
	api.SetScenesDir(dir)
	ts := httptest.NewServer(api.Handler(http.NotFoundHandler()))
	defer ts.Close()
	status := func(file string) int {
		resp, err := http.Get(ts.URL + "/api/scenefiles/" + file + "/changes")
		if err != nil {
			t.Fatal(err)
		}
		resp.Body.Close()
		return resp.StatusCode
	}
	if code := status("vocals.scn"); code != http.StatusConflict {
		t.Errorf("not connected: %d", code)
	}
	post(t, ts.URL+"/api/connect", `{"addr":"`+emuAddr+`"}`)
	connected(t, ts.URL)
	for file, want := range map[string]int{"none.scn": http.StatusNotFound, "bad.scn": http.StatusUnprocessableEntity, "x.txt": http.StatusBadRequest} {
		if code := status(file); code != want {
			t.Errorf("%s: %d, want %d", file, code, want)
		}
	}

	// not armed: reading is enough
	before := emuSrv.Store().Clone()
	var got sceneChanges
	getJSON(t, ts.URL+"/api/scenefiles/vocals.scn/changes", &got)
	if got.File != "vocals.scn" || got.Lines < 1000 || len(got.Changes) == 0 || len(got.Skipped) != 1 {
		t.Fatalf("%s: %d lines, %d changes, skipped %q", got.File, got.Lines, len(got.Changes), got.Skipped)
	}
	if d := diffScene(before, emuSrv.Store()); len(d) != 0 {
		t.Errorf("the preview changed the console: %+v", d)
	}

	post(t, ts.URL+"/api/arm", `{"armed":true}`)
	if code := post(t, ts.URL+"/api/scenefiles/vocals.scn/load", ""); code != http.StatusOK {
		t.Fatalf("load: %d", code)
	}
	told := map[string]string{}
	for _, c := range got.Changes {
		told[c.Addr] = c.Before + " → " + c.After
	}
	for _, c := range diffScene(before, emuSrv.Store()) {
		if w := c.Before + " → " + c.After; told[c.Addr] != w {
			t.Errorf("%s changed %s, the preview said %q", c.Addr, w, told[c.Addr])
		}
		delete(told, c.Addr)
	}
	if len(told) != 0 {
		t.Errorf("told, not changed: %v", told)
	}
	getJSON(t, ts.URL+"/api/scenefiles/vocals.scn/changes", &got)
	if len(got.Changes) != 0 {
		t.Errorf("once loaded: %+v", got.Changes[:min(5, len(got.Changes))])
	}
	if !strings.HasPrefix(got.Skipped[0], "/no/such") {
		t.Errorf("skipped: %q", got.Skipped)
	}
}
