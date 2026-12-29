package session

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"math"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/yoda-jm/tabula/pkg/audio"
	"github.com/yoda-jm/tabula/pkg/osc"
	"github.com/yoda-jm/tabula/pkg/scene"
	"github.com/yoda-jm/tabula/pkg/schema"
	"github.com/yoda-jm/tabula/pkg/state"
)

func demo(t *testing.T) *state.Store {
	t.Helper()
	st := state.New(schema.Build("M32C"))
	f, err := os.Open("../../testdata/scenes/demo.scn")
	if err != nil {
		t.Fatal(err)
	}
	defer f.Close()
	if _, errs := scene.Load(f, st, "test"); len(errs) > 0 {
		t.Fatal(errs)
	}
	return st
}

func lines(st *state.Store) map[string]string {
	out := map[string]string{}
	for _, n := range st.Schema().Nodes {
		if n.InScene {
			out[n.Path] = st.NodeLine(n)
		}
	}
	return out
}

func same(t *testing.T, what string, got, want *state.Store) {
	t.Helper()
	g, w := lines(got), lines(want)
	for path, line := range w {
		if g[path] != line {
			t.Fatalf("%s: %s\n got %q\nwant %q", what, path, g[path], line)
		}
	}
}

func TestRecordAndReplay(t *testing.T) {
	live := demo(t)
	dir := filepath.Join(t.TempDir(), "concert")
	rec, err := Start(dir, live, "M32C test", "set 1")
	if err != nil {
		t.Fatal(err)
	}
	before := demo(t)
	live.Set("/ch/12/mix/fader", osc.Float(0.6), "console")
	time.Sleep(20 * time.Millisecond)
	rec.Mark("Song 2")
	live.Set("/ch/13/mix/on", osc.Int(0), "console")
	live.ApplyText("/ch/14/config/name Lead Margot", "console")
	if err := rec.Stop(); err != nil {
		t.Fatal(err)
	}
	if _, err := Start(dir, live, "", ""); err == nil {
		t.Error("a second recording overwrote the session")
	}

	s, err := Open(dir)
	if err != nil {
		t.Fatal(err)
	}
	if s.Meta.Events != 3 || s.Meta.Markers != 1 || len(s.Markers()) != 1 || s.Markers()[0].Marker != "Song 2" {
		t.Fatalf("meta %+v, markers %+v", s.Meta, s.Markers())
	}
	// The snapshot opens as a regular scene file.
	f, _ := os.Open(filepath.Join(dir, "start.scn"))
	snap := state.New(schema.Build("M32C"))
	if _, errs := scene.Load(f, snap, "test"); len(errs) > 0 {
		t.Fatal(errs)
	}
	f.Close()
	same(t, "snapshot", snap, before)

	atStart := state.New(schema.Build("M32C"))
	s.StateAt(atStart, 0)
	same(t, "state at 0", atStart, before)
	atEnd := state.New(schema.Build("M32C"))
	s.StateAt(atEnd, s.Meta.Duration)
	same(t, "state at end", atEnd, live)

	// Replaying into a fresh store at high speed ends in the live state.
	target := state.New(schema.Build("M32C"))
	p := &Player{S: s, Target: StoreTarget{target}, Speed: 100}
	if err := p.Play(context.Background(), "M32C", 0); err != nil {
		t.Fatal(err)
	}
	same(t, "replay", target, live)

	metas, dirs, err := List(filepath.Dir(dir))
	if err != nil || len(metas) != 1 || dirs[0] != dir {
		t.Errorf("list: %v %v %v", metas, dirs, err)
	}
}

// The audio section of meta.json is updated while recording.
func TestRecordAudioMeta(t *testing.T) {
	dir := filepath.Join(t.TempDir(), "concert")
	rec, err := Start(dir, demo(t), "M32C test", "")
	if err != nil {
		t.Fatal(err)
	}
	a := &audio.Info{Rate: 48000, Bits: 24, Channels: 32, Offset: 0.42, Tracks: []audio.Track{{Channel: 1, Name: "Hang", File: "audio/01 Hang.wav"}}}
	if err := rec.SetAudio(a); err != nil {
		t.Fatal(err)
	}
	// Readable at once, as if the program died here.
	metas, _, err := List(filepath.Dir(dir))
	if err != nil || len(metas) != 1 || metas[0].Audio == nil || metas[0].Audio.Offset != 0.42 {
		t.Fatalf("meta while recording: %+v %v", metas, err)
	}
	a.Frames = 4800
	rec.SetAudio(a)
	rec.Stop()
	s, err := Open(dir)
	if err != nil || s.Meta.Audio == nil || s.Meta.Audio.Frames != 4800 || s.Meta.Audio.Tracks[0].Name != "Hang" {
		t.Errorf("meta: %+v %v", s.Meta, err)
	}
	if !rec.Started().Equal(s.Meta.Start) {
		t.Errorf("start %v, meta %v", rec.Started(), s.Meta.Start)
	}
}

// clock notes when each fader change of a replay arrives.
type clock struct {
	at   []time.Time
	text []string
}

func (c *clock) ApplyText(line string) error {
	if rest, ok := strings.CutPrefix(line, "/ch/01/mix/fader "); ok {
		c.at, c.text = append(c.at, time.Now()), append(c.text, rest)
	}
	return nil
}

// A replay keeps the recorded times, divided by the speed, without drifting.
func TestReplayTiming(t *testing.T) {
	s := &Session{Events: []Event{
		{T: 1.0, Addr: "/ch/01/mix/fader", Text: "-20.0"},
		{T: 1.3, Addr: "/ch/01/mix/fader", Text: "-15.0"},
		{T: 1.6, Marker: "Song 2"},
		{T: 1.6, Addr: "/ch/01/mix/fader", Text: "-10.0"},
		{T: 2.2, Addr: "/ch/01/mix/fader", Text: "-5.0"},
		{T: 3.1, Addr: "/ch/01/mix/fader", Text: "0.0"},
	}}
	c := &clock{}
	var progress []float64
	p := &Player{S: s, Target: c, Speed: 3, OnProgress: func(t float64) { progress = append(progress, t) }}
	if err := p.Play(context.Background(), "M32C", 1.0); err != nil {
		t.Fatal(err)
	}
	// the change at 1.0 is part of the state sent first, then 0.1 s, 0.2 s,
	// 0.4 s and 0.7 s after it at 3×
	if want := []string{"-15.0", "-10.0", "-5.0", "0.0"}; strings.Join(c.text, " ") != strings.Join(want, " ") {
		t.Fatalf("changes %q, want %q", c.text, want)
	}
	for i, want := range []float64{0.1, 0.3, 0.6} {
		got := c.at[i+1].Sub(c.at[0]).Seconds()
		t.Logf("change %d: %.4f s after the first, want %.1f", i+2, got, want)
		if math.Abs(got-want) > 0.05 {
			t.Errorf("change %d came %.3f s after the first, want %.3f", i+2, got, want)
		}
	}
	if fmt.Sprint(progress) != "[1.3 1.6 2.2 3.1]" {
		t.Errorf("progress %v", progress)
	}
}

// sentLines keeps every line a replay sends.
type sentLines struct{ sent []string }

func (l *sentLines) ApplyText(line string) error {
	l.sent = append(l.sent, line)
	return nil
}

// A virtual soundcheck keeps the console's inputs on the card: the routing
// switch is neither restored nor replayed, and the tracks start once the
// state is on the console, before the first timed change.
func TestReplaySkipAndReady(t *testing.T) {
	s := &Session{Events: []Event{
		{T: 0.5, Addr: "/config/routing/routswitch", Text: "REC"},
		{T: 0.6, Addr: "/ch/01/mix/fader", Text: "-5.0"},
	}}
	l := &sentLines{}
	ready := -1
	p := &Player{S: s, Target: l, Speed: 50,
		Skip:    func(path string) bool { return path == "/config/routing" || path == "/config/routing/routswitch" },
		OnReady: func() error { ready = len(l.sent); return nil }}
	if err := p.Play(context.Background(), "M32C", 0); err != nil {
		t.Fatal(err)
	}
	for _, line := range l.sent {
		if strings.HasPrefix(line, "/config/routing ") || strings.HasPrefix(line, "/config/routing/routswitch") {
			t.Errorf("sent %q", line)
		}
	}
	if ready < 1000 || ready != len(l.sent)-1 || l.sent[ready] != "/ch/01/mix/fader -5.0" {
		t.Errorf("ready after %d of %d lines", ready, len(l.sent))
	}
	p.OnReady = func() error { return errors.New("no player") }
	if err := p.Play(context.Background(), "M32C", 0); err == nil || err.Error() != "no player" {
		t.Errorf("failed start: %v", err)
	}
}

// TestOpenDamagedEvents reads a session whose events have a damaged line in
// the middle and a partial last line: only those are lost.
func TestOpenDamagedEvents(t *testing.T) {
	dir := t.TempDir()
	if err := os.WriteFile(filepath.Join(dir, "meta.json"), []byte(`{"start":"2026-10-26T20:00:00Z"}`), 0o644); err != nil {
		t.Fatal(err)
	}
	events := `{"t":1,"marker":"Song 1"}
{"t":2,"addr":"/ch/01/mix/fader","text":"-10.0","value":0.5}
{"t":3,"ad
{"t":4,"marker":"Song 2"}
{"t":5,"addr":"/ch/01/mix/on","text":"OFF","value":0}
{"t":6,"mar`
	if err := os.WriteFile(filepath.Join(dir, "events.jsonl"), []byte(events), 0o644); err != nil {
		t.Fatal(err)
	}
	s, err := Open(dir)
	if err != nil {
		t.Fatal(err)
	}
	var ts []float64
	for _, e := range s.Events {
		ts = append(ts, e.T)
	}
	if fmt.Sprint(ts) != "[1 2 4 5]" || fmt.Sprint(s.Damaged) != "[3 6]" {
		t.Fatalf("events at %v, damaged lines %v; want [1 2 4 5], [3 6]", ts, s.Damaged)
	}
	if m := s.Markers(); len(m) != 2 || m[1].Marker != "Song 2" {
		t.Fatalf("markers %+v", m)
	}
}

// A session may come from someone else: a track outside its folder is
// refused, so nothing reads, compresses or removes a file elsewhere.
func TestOpenTrackOutside(t *testing.T) {
	for file, ok := range map[string]bool{
		"audio/01 Hang.wav": true, "": true,
		"../other/01.wav": false, "audio/../../01.wav": false, "/tmp/01.wav": false,
	} {
		dir := t.TempDir()
		meta, _ := json.Marshal(Meta{Format: 1, Audio: &audio.Info{Rate: 48000, Bits: 24, Channels: 2,
			Tracks: []audio.Track{{Channel: 1, File: file}}}})
		os.WriteFile(filepath.Join(dir, "meta.json"), meta, 0o644)
		os.WriteFile(filepath.Join(dir, "events.jsonl"), []byte(`{"t":1,"marker":"Song 1"}`+"\n"), 0o644)
		if _, err := Open(dir); (err == nil) != ok {
			t.Errorf("track file %q: %v", file, err)
		}
	}
}

// TestRecordWriteError keeps the first error writing the changes, for the
// server to report: the changes after it are lost.
func TestRecordWriteError(t *testing.T) {
	live := demo(t)
	rec, err := Start(t.TempDir(), live, "M32C test", "")
	if err != nil {
		t.Fatal(err)
	}
	defer rec.Stop()
	live.Set("/ch/12/mix/fader", osc.Float(0.6), "console")
	if err := rec.Err(); err != nil {
		t.Fatalf("error before the disk fails: %v", err)
	}
	rec.events.Close() // the disk fails
	live.Set("/ch/12/mix/fader", osc.Float(0.7), "console")
	for deadline := time.Now().Add(2 * time.Second); rec.Err() == nil; time.Sleep(10 * time.Millisecond) {
		if time.Now().After(deadline) {
			t.Fatal("no error once the changes cannot be written")
		}
	}
}

// hangingDisk takes nothing until released, as a disk that hangs.
type hangingDisk struct {
	release chan struct{}
	f       *os.File
}

func (h *hangingDisk) Write(p []byte) (int, error) {
	<-h.release
	return h.f.Write(p)
}

func (h *hangingDisk) Close() error { return h.f.Close() }

// TestRecordHangingDisk: a disk that hangs never holds up the store (the
// live view): the changes wait in a queue, the backlog says so, and once
// the queue is full the next ones are counted as lost.
func TestRecordHangingDisk(t *testing.T) {
	disk := &hangingDisk{release: make(chan struct{})}
	defer func(f func(string) (io.WriteCloser, error), n int) { createEvents, queueBatches = f, n }(createEvents, queueBatches)
	createEvents = func(p string) (io.WriteCloser, error) {
		f, err := os.Create(p)
		disk.f = f
		return disk, err
	}
	queueBatches = 50
	live := demo(t)
	dir := t.TempDir()
	rec, err := Start(dir, live, "M32C test", "")
	if err != nil {
		t.Fatal(err)
	}
	done := make(chan struct{})
	go func() {
		for i := range 4096 + 60 { // more than the queue and the writer's buffer hold
			live.Set("/ch/12/mix/fader", osc.Float(float32(i%100)/100), "console")
		}
		close(done)
	}()
	select {
	case <-done:
	case <-time.After(5 * time.Second):
		t.Fatal("the store waits for the disk")
	}
	if n, since := rec.Backlog(); n == 0 || since.IsZero() {
		t.Errorf("backlog: %d since %v", n, since)
	}
	if err := rec.Err(); err == nil || !strings.Contains(err.Error(), "not written") {
		t.Errorf("lost changes: %v", err)
	}
	close(disk.release) // the disk is back: what was queued is written
	for deadline := time.Now().Add(2 * time.Second); ; time.Sleep(5 * time.Millisecond) {
		if n, _ := rec.Backlog(); n == 0 {
			break
		}
		if time.Now().After(deadline) {
			t.Fatal("the queue is not written once the disk is back")
		}
	}
	rec.Mark("after")
	if err := rec.Stop(); err != nil && !strings.Contains(err.Error(), "not written") {
		t.Fatal(err)
	}
	if n, _ := rec.Backlog(); n != 0 {
		t.Errorf("backlog after the stop: %d", n)
	}
	s, err := Open(dir)
	if err != nil {
		t.Fatal(err)
	}
	if m := s.Markers(); len(m) != 1 || m[0].Marker != "after" || len(s.Events) < 50 {
		t.Errorf("%d events, markers %+v", len(s.Events), m)
	}
}

// TestRecordConsoleLater: a recording started without the console (the
// audio alone) gets it once it connects: its snapshot of then, its changes
// from then on.
func TestRecordConsoleLater(t *testing.T) {
	dir := t.TempDir()
	rec, err := Start(dir, nil, "", "doors")
	if err != nil {
		t.Fatal(err)
	}
	if rec.Attached() {
		t.Error("attached without a console")
	}
	time.Sleep(20 * time.Millisecond)
	live := demo(t)
	if err := rec.Attach(live, "M32C test"); err != nil {
		t.Fatal(err)
	}
	if err := rec.Attach(live, "again"); err == nil {
		t.Error("attached twice")
	}
	live.Set("/ch/12/mix/fader", osc.Float(0.25), "console")
	if err := rec.Stop(); err != nil {
		t.Fatal(err)
	}
	s, err := Open(dir)
	if err != nil {
		t.Fatal(err)
	}
	m := s.Markers()
	if s.Meta.Console != "M32C test" || s.Meta.ConsoleFrom < 0.02 || len(s.Start) < 1000 || s.Meta.Events < 1 ||
		len(m) != 1 || m[0].Marker != "console connected" || m[0].T < s.Meta.ConsoleFrom {
		t.Errorf("meta %+v, %d snapshot lines, markers %+v", s.Meta, len(s.Start), m)
	}

	// never connected: a session of the audio alone, which opens
	dir = t.TempDir()
	if rec, err = Start(dir, nil, "", ""); err != nil {
		t.Fatal(err)
	}
	rec.Stop()
	if s, err = Open(dir); err != nil || len(s.Start) != 0 || len(s.Events) != 0 {
		t.Errorf("audio alone: %v %+v", err, s)
	}
}

// A marker added in a review goes after the changes, on its own line even
// when the last one was left unfinished, and is counted in meta.json.
func TestAddMarker(t *testing.T) {
	dir := t.TempDir()
	os.WriteFile(filepath.Join(dir, "meta.json"), []byte(`{"format":1,"events":1,"markers":0,"duration":10}`), 0o644)
	os.WriteFile(filepath.Join(dir, "events.jsonl"), []byte(`{"t":2,"addr":"/ch/01/mix/on","text":"OFF"}`), 0o644)
	if _, err := AddMarker(dir, 5, "Solo"); err != nil {
		t.Fatal(err)
	}
	if _, err := AddMarker(dir, 1, "Intro"); err != nil {
		t.Fatal(err)
	}
	s, err := Open(dir)
	if err != nil {
		t.Fatal(err)
	}
	m := s.Markers()
	if len(s.Damaged) > 0 || len(m) != 2 || m[0].Marker != "Intro" || m[1].Marker != "Solo" || m[1].Origin != "review" || s.Meta.Markers != 2 {
		t.Errorf("markers %+v, damaged %v, meta %d", m, s.Damaged, s.Meta.Markers)
	}
	if len(s.Events) != 3 || s.Events[1].Addr != "/ch/01/mix/on" {
		t.Errorf("events: %+v", s.Events)
	}
}

// The mark editor replaces the markers; the changes, unreadable lines
// too, stay as they were.
func TestSetMarkers(t *testing.T) {
	dir := t.TempDir()
	os.WriteFile(filepath.Join(dir, "meta.json"), []byte(`{"format":1,"events":2,"markers":2,"duration":10}`), 0o644)
	os.WriteFile(filepath.Join(dir, "events.jsonl"), []byte(`{"t":1,"marker":"1. Intro"}
{"t":2,"addr":"/ch/01/mix/on","text":"OFF"}
not json
{"t":6,"marker":"Mark 0:06","origin":"review"}
{"t":7,"addr":"/ch/01/mix/on","text":"ON"}
`), 0o644)
	err := SetMarkers(dir, []Event{{T: 8, Marker: "Encore"}, {T: 1, Marker: "1. Opening"}, {T: 6, Marker: "Feedback", Origin: "review"}})
	if err != nil {
		t.Fatal(err)
	}
	s, err := Open(dir)
	if err != nil {
		t.Fatal(err)
	}
	var got []string
	for _, m := range s.Markers() {
		got = append(got, fmt.Sprintf("%g %s %s", m.T, m.Marker, m.Origin))
	}
	if strings.Join(got, "|") != "1 1. Opening |6 Feedback review|8 Encore " || s.Meta.Markers != 3 {
		t.Errorf("markers: %q, meta %d", got, s.Meta.Markers)
	}
	if len(s.Events) != 5 || len(s.Damaged) != 1 {
		t.Errorf("events %d, damaged %v", len(s.Events), s.Damaged)
	}
	if data, _ := os.ReadFile(filepath.Join(dir, "events.jsonl")); !strings.Contains(string(data), "not json\n") {
		t.Error("the unreadable line is gone")
	}
	if err := SetMarkers(dir, nil); err != nil {
		t.Fatal(err)
	}
	if s, _ := Open(dir); len(s.Markers()) != 0 || s.Meta.Markers != 0 || len(s.Events) != 2 {
		t.Errorf("no markers: %+v", s.Events)
	}
}
