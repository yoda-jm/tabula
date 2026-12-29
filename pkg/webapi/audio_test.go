package webapi

import (
	"context"
	"encoding/binary"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"runtime"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/yoda-jm/tabula/pkg/audio"
	"github.com/yoda-jm/tabula/pkg/session"
)

// liveSource is an in-process recorder: 32 channels of s32le at real-time
// pace (channel number in the high byte), until closed; it ends by itself
// after stopAfter frames if set.
func liveSource(stopAfter int) func() (io.ReadCloser, error) {
	return func() (io.ReadCloser, error) {
		pr, pw := io.Pipe()
		go func() {
			start := time.Now()
			for n := 0; stopAfter == 0 || n < stopAfter; n += 480 {
				time.Sleep(time.Until(start.Add(time.Duration(n+480) * time.Second / 48000)))
				b := make([]byte, 0, 480*32*4)
				for k := 0; k < 480; k++ {
					for ch := 1; ch <= 32; ch++ {
						b = binary.LittleEndian.AppendUint32(b, uint32(ch<<24))
					}
				}
				if _, err := pw.Write(b); err != nil {
					return
				}
			}
			pw.Close()
		}()
		return pr, nil
	}
}

func getRecord(t *testing.T, url string) recordView {
	t.Helper()
	var v recordView
	getJSON(t, url+"/api/record", &v)
	return v
}

func waitRecord(t *testing.T, url, what string, ok func(recordView) bool) recordView {
	t.Helper()
	for deadline := time.Now().Add(10 * time.Second); ; time.Sleep(20 * time.Millisecond) {
		v := getRecord(t, url)
		if ok(v) {
			return v
		}
		if time.Now().After(deadline) {
			t.Fatalf("waiting for %s: %+v (audio %+v)", what, v, v.Audio)
		}
	}
}

func TestAudioRecording(t *testing.T) {
	_, emuAddr := startEmu(t)
	api := New(quiet)
	sessions := t.TempDir()
	api.SetSessionsDir(sessions)
	api.SetAudioConfig(audio.DefaultConfig(), filepath.Join(sessions, "audio.json"))
	api.audio.source = liveSource(0)
	h := api.Handler(http.NotFoundHandler())
	ts := httptest.NewServer(h)
	defer ts.Close()

	if code := post(t, ts.URL+"/api/audio/config", `{"enabled":true,"recorder":"arecord","device":"hw:CARD=X32,DEV=0","tracks":"1-16"}`); code != http.StatusOK {
		t.Fatalf("config: %d", code)
	}
	if code := post(t, ts.URL+"/api/audio/config", `{"tracks":"1-40"}`); code != http.StatusBadRequest {
		t.Errorf("bad config: %d", code)
	}
	var av audioView
	getJSON(t, ts.URL+"/api/audio", &av)
	if !av.Config.Enabled || av.ByteRate != 16*48000*3 || !strings.HasPrefix(av.Command, "arecord -D hw:CARD=X32,DEV=0 -c 32") ||
		av.Free <= 0 || av.Remaining <= 0 || av.Templates["parecord"] == "" {
		t.Errorf("audio: %+v", av)
	}
	if saved, err := audio.LoadConfig(filepath.Join(sessions, "audio.json")); err != nil || saved.Tracks != "1-16" {
		t.Errorf("saved config: %+v %v", saved, err)
	}

	if len(av.Names) != 0 {
		t.Errorf("names before connecting: %q", av.Names)
	}
	post(t, ts.URL+"/api/connect", `{"addr":"`+emuAddr+`"}`)
	connected(t, ts.URL)
	getJSON(t, ts.URL+"/api/audio", &av)
	if len(av.Names) != 32 || av.Names[0] != "Hang" || av.Names[10] != "" || av.Names[22] != "FacadeL" {
		t.Errorf("track names: %q", av.Names)
	}
	if code := post(t, ts.URL+"/api/record/start", `{"note":"set 1"}`); code != http.StatusOK {
		t.Fatalf("record start: %d", code)
	}
	v := waitRecord(t, ts.URL, "audio", func(v recordView) bool { return v.Audio != nil && v.Audio.Seconds > 0.3 })
	if v.Audio.State != audio.Recording || v.Audio.Command != "" || v.Audio.Device != "" || len(v.Audio.Tracks) != 16 {
		t.Errorf("record status: %+v", v.Audio)
	}
	// Busy input: no test while recording.
	if code := post(t, ts.URL+"/api/audio/test", ``); code != http.StatusConflict {
		t.Errorf("test while recording: %d", code)
	}
	post(t, ts.URL+"/api/record/mark", `{"label":"Song 2"}`)
	if w := local(h, "DELETE", "/api/sessions/"+v.Name, ""); w.Code != http.StatusConflict {
		t.Errorf("delete while recording: %d", w.Code)
	}
	time.Sleep(100 * time.Millisecond)
	if code := post(t, ts.URL+"/api/record/stop", ``); code != http.StatusOK {
		t.Fatalf("stop: %d", code)
	}

	var list []sessionView
	getJSON(t, ts.URL+"/api/sessions", &list)
	if len(list) != 1 || list[0].Meta.Audio == nil {
		t.Fatalf("sessions: %+v", list)
	}
	name, a := list[0].Name, list[0].Meta.Audio
	if a.Frames < 0.3*48000 || a.Offset <= 0 || a.Offset > 1 || a.Error != "" || a.Tracks[0].File != "audio/01 Hang.wav" ||
		a.Tracks[11].File != "audio/12 Vx Theo.wav" || a.Tracks[10].File != "audio/Track 11.wav" {
		t.Errorf("audio meta: %+v", a)
	}
	dir := filepath.Join(sessions, name)
	for _, tr := range a.Tracks {
		info, err := audio.ReadWAV(filepath.Join(dir, tr.File))
		if err != nil || info.Frames != a.Frames || info.Bits != 24 {
			t.Errorf("%s: %+v %v", tr.File, info, err)
		}
	}
	for _, f := range []string{name + ".rpp", "labels.txt"} {
		if _, err := os.Stat(filepath.Join(dir, f)); err != nil {
			t.Errorf("export in the session: %v", err)
		}
	}

	resp, err := http.Get(ts.URL + "/api/sessions/" + name + "/export?format=reaper")
	if err != nil {
		t.Fatal(err)
	}
	body, _ := io.ReadAll(resp.Body)
	resp.Body.Close()
	if resp.StatusCode != http.StatusOK || !strings.Contains(string(body), `FILE "audio/01 Hang.wav"`) ||
		resp.Header.Get("Content-Disposition") != `attachment; filename="`+name+`.rpp"` {
		t.Errorf("reaper export: %d %s %s", resp.StatusCode, resp.Header, body)
	}
	resp, _ = http.Get(ts.URL + "/api/sessions/" + name + "/export?format=audacity")
	body, _ = io.ReadAll(resp.Body)
	resp.Body.Close()
	if !strings.HasSuffix(string(body), "\tSong 2\n") {
		t.Errorf("labels: %q", body)
	}
	resp, _ = http.Get(ts.URL + "/api/sessions/" + name + "/export?format=csv")
	body, _ = io.ReadAll(resp.Body)
	resp.Body.Close()
	if !strings.HasPrefix(string(body), "time,audio_time,clock,type") || !strings.Contains(string(body), ",marker,") {
		t.Errorf("csv: %q", body)
	}
	resp, _ = http.Get(ts.URL + "/api/sessions/" + name + "/export?format=chapters")
	body, _ = io.ReadAll(resp.Body)
	resp.Body.Close()
	if !strings.HasPrefix(string(body), "00:00:00 : ") || !strings.Contains(string(body), " : Song 2\n") ||
		resp.Header.Get("Content-Disposition") != `attachment; filename="`+name+` chapters.txt"` {
		t.Errorf("chapters: %s %q", resp.Header, body)
	}
	resp, _ = http.Get(ts.URL + "/api/sessions/" + name + "/export?format=midi")
	resp.Body.Close()
	if resp.StatusCode != http.StatusBadRequest {
		t.Errorf("unknown export: %d", resp.StatusCode)
	}

	// The console at the start: in the details, and as a scene file.
	var detail sessionView
	getJSON(t, ts.URL+"/api/sessions/"+name, &detail)
	if detail.Snapshot < 3000 || !detail.Scene {
		t.Errorf("snapshot: %d lines, scene %v", detail.Snapshot, detail.Scene)
	}
	resp, _ = http.Get(ts.URL + "/api/sessions/" + name + "/export?format=scene")
	body, _ = io.ReadAll(resp.Body)
	resp.Body.Close()
	if resp.StatusCode != http.StatusOK || !strings.HasPrefix(string(body), "#4.0#") || !strings.Contains(string(body), `/ch/01/config "Hang"`) ||
		resp.Header.Get("Content-Disposition") != `attachment; filename="`+name+`.scn"` {
		t.Errorf("scene export: %d %s %.80q", resp.StatusCode, resp.Header, body)
	}

	// A test of the input: levels of every channel, nothing written.
	testFor = 1200 * time.Millisecond
	resp, err = http.Post(ts.URL+"/api/audio/test", "application/json", strings.NewReader(`{"enabled":true,"tracks":"1-4"}`))
	if err != nil {
		t.Fatal(err)
	}
	var st audio.Status
	decode(t, resp, &st)
	if len(st.Peaks) != 4 || st.Peaks[3] < 0.03 || st.Peaks[3] > 0.04 || st.Tracks[0].Name != "Hang" {
		t.Errorf("test: %+v", st)
	}

	// Recording, audio and exports are the engineer's.
	api.SetGuestRole(RoleViewer)
	for _, u := range []string{"/api/audio", "/api/audio/devices", "/api/sessions/" + name + "/export?format=csv"} {
		if w := remote(h, "GET", u, "", ""); w.Code != http.StatusForbidden {
			t.Errorf("viewer %s: %d", u, w.Code)
		}
	}

	// Deleting a session: the engineer's, the whole directory.
	if w := remote(h, "DELETE", "/api/sessions/"+name, "", ""); w.Code != http.StatusForbidden {
		t.Errorf("viewer delete: %d", w.Code)
	}
	for _, bad := range []string{"..", ".hidden", "nope"} {
		// ".." is cleaned away by the router (a redirect), the others are not sessions
		if w := local(h, "DELETE", "/api/sessions/"+bad, ""); w.Code != http.StatusNotFound && (bad != ".." || w.Code < 300) {
			t.Errorf("delete %q: %d", bad, w.Code)
		}
	}
	if _, err := os.Stat(filepath.Join(sessions, "audio.json")); err != nil {
		t.Fatal("a bad name removed the sessions directory")
	}
	if w := local(h, "DELETE", "/api/sessions/"+name, ""); w.Code != http.StatusNoContent {
		t.Fatalf("delete: %d %s", w.Code, w.Body)
	}
	if _, err := os.Stat(dir); !os.IsNotExist(err) {
		t.Errorf("session directory still there: %v", err)
	}
	if w := local(h, "GET", "/api/sessions/"+name, ""); w.Code != http.StatusNotFound {
		t.Errorf("deleted session: %d", w.Code)
	}
	if _, err := os.Stat(filepath.Join(sessions, "audio.json")); err != nil {
		t.Errorf("audio settings deleted with the session: %v", err)
	}
}

func decode(t *testing.T, resp *http.Response, v any) {
	t.Helper()
	defer resp.Body.Close()
	data, _ := io.ReadAll(resp.Body)
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("%d %s", resp.StatusCode, data)
	}
	if err := json.Unmarshal(data, v); err != nil {
		t.Fatal(err)
	}
}

// An audio capture that fails leaves the recording of the changes going.
func TestAudioFailure(t *testing.T) {
	_, emuAddr := startEmu(t)
	api := New(quiet)
	sessions := t.TempDir()
	api.SetSessionsDir(sessions)
	cfg := audio.DefaultConfig()
	cfg.Enabled = true
	api.SetAudioConfig(cfg, "")
	api.audio.source = func() (io.ReadCloser, error) { return nil, errors.New("device busy") }
	ts := httptest.NewServer(api.Handler(http.NotFoundHandler()))
	defer ts.Close()
	post(t, ts.URL+"/api/connect", `{"addr":"`+emuAddr+`"}`)
	connected(t, ts.URL)

	if code := post(t, ts.URL+"/api/record/start", ``); code != http.StatusOK {
		t.Fatalf("record start: %d", code)
	}
	v := getRecord(t, ts.URL)
	if !v.Recording || v.Audio == nil || v.Audio.State != audio.Failed || !strings.Contains(v.Audio.Error, "device busy") {
		t.Errorf("start failed: %+v %+v", v, v.Audio)
	}
	post(t, ts.URL+"/api/record/stop", ``)
	if code := post(t, ts.URL+"/api/audio/restart", ``); code != http.StatusConflict {
		t.Errorf("restart, not recording: %d", code)
	}

	// The device is fixed during the recording: the audio starts again in
	// the same session, its files replacing the empty ones.
	time.Sleep(time.Second) // sessions are named by the second
	post(t, ts.URL+"/api/record/start", ``)
	failed := getRecord(t, ts.URL)
	api.audio.source = liveSource(0)
	resp, err := http.Post(ts.URL+"/api/audio/restart", "application/json", nil)
	if err != nil {
		t.Fatal(err)
	}
	v = recordView{}
	json.NewDecoder(resp.Body).Decode(&v)
	resp.Body.Close()
	if resp.StatusCode != http.StatusOK || v.Name != failed.Name || v.Audio == nil || v.Audio.State != audio.Recording || v.Audio.Error != "" {
		t.Errorf("restart: %d %+v %+v", resp.StatusCode, v, v.Audio)
	}
	if code := post(t, ts.URL+"/api/audio/restart", ``); code != http.StatusConflict {
		t.Errorf("restart while recording audio: %d", code)
	}
	time.Sleep(200 * time.Millisecond)
	post(t, ts.URL+"/api/record/stop", ``)
	ses, err := session.Open(filepath.Join(sessions, failed.Name))
	if err != nil {
		t.Fatal(err)
	}
	if a := ses.Meta.Audio; a == nil || a.Error != "" || a.Frames == 0 || len(a.Tracks) != 32 {
		t.Errorf("restarted audio: %+v", a)
	} else if fi, err := os.Stat(filepath.Join(ses.Dir, filepath.FromSlash(a.Tracks[0].File))); err != nil || fi.Size() <= 80 {
		t.Errorf("restarted file: %v %v", fi, err)
	}
	os.RemoveAll(ses.Dir) // the list below counts the failures

	// The recorder dies in the middle of the show: it is started again, in
	// the same session and files, the gap marked.
	api.audio.source = liveSource(9600)
	time.Sleep(time.Second) // sessions are named by the second
	if code := post(t, ts.URL+"/api/record/start", ``); code != http.StatusOK {
		t.Fatalf("record start: %d", code)
	}
	v = waitRecord(t, ts.URL, "the audio back", func(v recordView) bool {
		return v.Audio != nil && v.Audio.State == audio.Recording && len(v.Audio.Gaps) > 0
	})
	if !v.Recording || v.Audio.Error != "" || !strings.Contains(v.Audio.Gaps[0].Why, "the recorder stopped") {
		t.Errorf("mid-show: %+v %+v", v, v.Audio)
	}
	if code := post(t, ts.URL+"/api/audio/restart", ``); code != http.StatusConflict {
		t.Errorf("restart while the audio is recorded: %d", code)
	}
	post(t, ts.URL+"/api/record/mark", `{"label":"after"}`)
	post(t, ts.URL+"/api/record/stop", ``)
	var list []sessionView
	getJSON(t, ts.URL+"/api/sessions", &list)
	if len(list) != 2 || list[0].Meta.Audio == nil || list[0].Meta.Audio.Frames <= 9600 || len(list[0].Meta.Audio.Gaps) == 0 ||
		list[0].Meta.Audio.Error != "" || !strings.Contains(list[1].Meta.Audio.Error, "device busy") {
		t.Errorf("sessions: %+v", list)
	}
	ses, err = session.Open(filepath.Join(sessions, list[0].Name))
	var marks []string
	for _, m := range ses.Markers() {
		marks = append(marks, m.Marker)
	}
	if err != nil || len(marks) < 3 || !strings.HasPrefix(marks[0], "audio lost (the recorder stopped") ||
		!strings.HasPrefix(marks[1], "audio back after") || !slices.Contains(marks, "after") {
		t.Errorf("session: %v, markers %q", err, marks)
	}
}

// An engineer link must not be a way to run programs on the machine running
// tabula: only that machine chooses a custom recorder command.
func TestCustomRecorderIsLocalOnly(t *testing.T) {
	api := New(quiet)
	api.audio.devices = func(context.Context) []audio.Device {
		return []audio.Device{{Recorder: "arecord", ID: "hw:0", Name: "DN32-USB", Channels: 32}}
	}
	h := api.Handler(http.NotFoundHandler())
	g, _ := addConnected(api, "FOH tablet", RoleEngineer, 0)
	custom := `{"enabled":true,"recorder":"custom","command":"sh -c 'touch /tmp/owned'","tracks":"1-2","channels":2}`
	if w := remote(h, "POST", "/api/audio/config", custom, g.Token); w.Code != http.StatusForbidden {
		t.Errorf("remote engineer, custom command: %d %s", w.Code, w.Body)
	}
	if w := remote(h, "POST", "/api/audio/test", custom, g.Token); w.Code != http.StatusForbidden {
		t.Errorf("remote engineer, custom test: %d %s", w.Code, w.Body)
	}
	if w := local(h, "POST", "/api/audio/config", custom); w.Code != http.StatusOK {
		t.Fatalf("local, custom command: %d %s", w.Code, w.Body)
	}
	// The remote engineer may keep it (changing the tracks) but not change it.
	same := strings.Replace(custom, `"1-2"`, `"1"`, 1)
	if w := remote(h, "POST", "/api/audio/config", same, g.Token); w.Code != http.StatusOK {
		t.Errorf("remote engineer, same command: %d %s", w.Code, w.Body)
	}
	other := strings.Replace(custom, "owned", "owned2", 1)
	if w := remote(h, "POST", "/api/audio/config", other, g.Token); w.Code != http.StatusForbidden {
		t.Errorf("remote engineer, other command: %d %s", w.Code, w.Body)
	}
	if w := remote(h, "POST", "/api/audio/config", `{"enabled":true,"recorder":"arecord","device":"hw:0","tracks":"1-16"}`, g.Token); w.Code != http.StatusOK {
		t.Errorf("remote engineer, arecord: %d %s", w.Code, w.Body)
	}
	// nor a command to play the tracks (a virtual soundcheck)
	play := `{"enabled":true,"recorder":"arecord","device":"hw:0","tracks":"1-16","play_command":"sh -c 'touch /tmp/owned'"}`
	if w := remote(h, "POST", "/api/audio/config", play, g.Token); w.Code != http.StatusForbidden {
		t.Errorf("remote engineer, play command: %d %s", w.Code, w.Body)
	}
	if w := local(h, "POST", "/api/audio/config", play); w.Code != http.StatusOK {
		t.Errorf("local, play command: %d %s", w.Code, w.Body)
	}
	if w := remote(h, "POST", "/api/audio/config", play, g.Token); w.Code != http.StatusOK {
		t.Errorf("remote engineer, same play command: %d %s", w.Code, w.Body)
	}

	// nor a device that is not in the list, to record from or to play to:
	// the recorder may read more than a name in it
	for _, body := range []string{
		`{"enabled":true,"recorder":"arecord","device":"plug:other","tracks":"1-16"}`,
		`{"enabled":true,"recorder":"arecord","device":"hw:0","tracks":"1-16","play_to":"plug:other"}`,
	} {
		for _, url := range []string{"/api/audio/config", "/api/audio/test"} {
			if w := remote(h, "POST", url, body, g.Token); w.Code != http.StatusForbidden {
				t.Errorf("remote engineer, %s %s: %d %s", url, body, w.Code, w.Body)
			}
		}
	}
	other = `{"enabled":true,"recorder":"arecord","device":"plug:other","tracks":"1-16","channels":32,"play_command":"sh -c 'touch /tmp/owned'"}`
	if w := local(h, "POST", "/api/audio/config", other); w.Code != http.StatusOK {
		t.Errorf("local, a device typed: %d %s", w.Code, w.Body)
	}
	if w := remote(h, "POST", "/api/audio/config", strings.Replace(other, `"1-16"`, `"1-8"`, 1), g.Token); w.Code != http.StatusOK {
		t.Errorf("remote engineer, same device: %d %s", w.Code, w.Body)
	}

	// With a password, the engineer signs in on this machine to choose one;
	// a session from another device cannot.
	mine := cookieOf(from(h, here, "POST", "/api/access/password", `{"password":"correct horse"}`, ""))
	tab := cookieOf(from(h, phone, "POST", "/api/login", `{"password":"correct horse"}`, ""))
	third := strings.Replace(custom, "owned", "owned3", 1)
	if w := from(h, here, "POST", "/api/audio/config", third, ""); w.Code != http.StatusForbidden {
		t.Errorf("this machine, not signed in: %d %s", w.Code, w.Body)
	}
	if w := from(h, phone, "POST", "/api/audio/config", third, tab); w.Code != http.StatusForbidden {
		t.Errorf("remote session, custom command: %d %s", w.Code, w.Body)
	}
	if w := from(h, here, "POST", "/api/audio/config", third, mine); w.Code != http.StatusOK {
		t.Errorf("signed in on this machine, custom command: %d %s", w.Code, w.Body)
	}
}

// A device that is not the console's card is said before recording, with
// the card to use instead, and while recording.
func TestAudioDeviceCheck(t *testing.T) {
	if runtime.GOOS != "linux" {
		t.Skip("the device check knows Linux devices")
	}
	_, emuAddr := startEmu(t)
	api := New(quiet)
	api.SetSessionsDir(t.TempDir())
	cfg := audio.DefaultConfig()
	cfg.Enabled, cfg.Device = true, "hw:CARD=PCH,DEV=0"
	api.SetAudioConfig(cfg, "")
	api.audio.source = liveSource(0)
	api.audio.devices = func(context.Context) []audio.Device {
		return []audio.Device{
			{Recorder: "arecord", ID: "hw:CARD=PCH,DEV=0", Name: "HDA Intel PCH", Channels: 2},
			{Recorder: "arecord", ID: "hw:CARD=DN32USB,DEV=0", Name: "DN32-USB", Channels: 32, Console: true},
		}
	}
	ts := httptest.NewServer(api.Handler(http.NotFoundHandler()))
	defer ts.Close()

	var av audioView
	getJSON(t, ts.URL+"/api/audio", &av)
	if av.Check == nil || len(av.Check.Problems) != 1 || !strings.Contains(av.Check.Problems[0], "not the console's card") ||
		av.Check.Console == nil || av.Check.Console.ID != "hw:CARD=DN32USB,DEV=0" {
		t.Fatalf("check: %+v", av.Check)
	}

	post(t, ts.URL+"/api/connect", `{"addr":"`+emuAddr+`"}`)
	connected(t, ts.URL)
	post(t, ts.URL+"/api/record/start", ``)
	v := waitRecord(t, ts.URL, "warning", func(v recordView) bool { return v.Audio != nil && len(v.Audio.Warnings) > 0 })
	if v.Audio.State != audio.Recording || !strings.Contains(v.Audio.Warnings[0], "HDA Intel PCH, not the console's card") {
		t.Errorf("live: %+v", v.Audio)
	}
	post(t, ts.URL+"/api/record/stop", ``)

	// Saving 32 channels of the laptop's card is refused: it has 2.
	resp, err := http.Post(ts.URL+"/api/audio/config", "application/json",
		strings.NewReader(`{"enabled":true,"recorder":"arecord","device":"hw:CARD=PCH,DEV=0","channels":32}`))
	if err != nil {
		t.Fatal(err)
	}
	body, _ := io.ReadAll(resp.Body)
	resp.Body.Close()
	if resp.StatusCode != http.StatusBadRequest || !strings.Contains(string(body), "has 2 input channels, not 32: set Channels of the device to 2, or record from the console's card, DN32-USB") {
		t.Errorf("too many channels: %d %s", resp.StatusCode, body)
	}
	if code := post(t, ts.URL+"/api/audio/config", `{"enabled":true,"recorder":"arecord","device":"hw:CARD=PCH,DEV=0","channels":2}`); code != http.StatusOK {
		t.Errorf("2 channels: %d", code)
	}
	if code := post(t, ts.URL+"/api/audio/config", `{"enabled":true,"recorder":"arecord","device":"hw:CARD=DN32USB,DEV=0","channels":32}`); code != http.StatusOK {
		t.Fatalf("config: %d", code)
	}
	av = audioView{}
	getJSON(t, ts.URL+"/api/audio", &av)
	if av.Check != nil {
		t.Errorf("console card: %+v", av.Check)
	}
}
