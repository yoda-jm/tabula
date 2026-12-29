package webapi

import (
	"bufio"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

// linkServer is a server with an access file and one link, Theo's.
func linkServer(t *testing.T) (*Server, http.Handler, Grant) {
	t.Helper()
	api := New(quiet)
	if err := api.SetAccessFile(filepath.Join(t.TempDir(), "access.json")); err != nil {
		t.Fatal(err)
	}
	g, err := api.acc.add("Theo", RoleMusician, 3)
	if err != nil {
		t.Fatal(err)
	}
	return api, api.Handler(http.NotFoundHandler()), g
}

func accessOf(t *testing.T, h http.Handler, addr, token string) accessView {
	t.Helper()
	w := from(h, addr, "GET", "/api/access", "", token)
	if w.Code != http.StatusOK {
		t.Fatalf("access: %d %s", w.Code, w.Body)
	}
	if strings.Contains(w.Body.String(), `"hash"`) {
		t.Errorf("a device's hash is sent: %s", w.Body)
	}
	var v accessView
	json.Unmarshal(w.Body.Bytes(), &v)
	return v
}

func TestDevices(t *testing.T) {
	api, h, g := linkServer(t)
	open := func(addr, link, cookie string) string {
		t.Helper()
		w := from(h, addr, "GET", "/a/"+link, "", cookie)
		if w.Code != http.StatusSeeOther {
			t.Fatalf("open the link: %d", w.Code)
		}
		return cookieOf(w)
	}
	a, b := open(phone, g.Token, ""), open(other, g.Token, "")
	if a == "" || a == b || a == g.Token {
		t.Fatalf("cookies %q %q", a, b)
	}
	if v := whoFor(t, h, phone, a); v.Role != RoleMusician || v.Bus != 3 || !v.Link || v.Session {
		t.Errorf("a device: %+v", v)
	}
	if again := open(phone, g.Token, a); again != "" {
		t.Errorf("the same device got another cookie")
	}
	devices := accessOf(t, h, here, "").Grants[0].Devices
	if len(devices) != 2 || devices[0].Name != "Firefox on Linux" || devices[0].Seen.IsZero() {
		t.Fatalf("devices: %+v", devices)
	}
	data, _ := os.ReadFile(api.acc.path)
	if strings.Contains(string(data), a) || strings.Contains(string(data), "192.0.2.10") {
		t.Errorf("the file holds a device's cookie or address: %s", data)
	}

	// Only the engineer disconnects; one device goes, the other and the link stay.
	path := "/api/access/" + g.ID + "/devices"
	if w := from(h, phone, "DELETE", path, "", a); w.Code != http.StatusForbidden {
		t.Errorf("a musician disconnects: %d", w.Code)
	}
	if w := from(h, here, "DELETE", path+"/"+devices[0].ID, "", ""); w.Code != http.StatusNoContent {
		t.Fatalf("disconnect: %d %s", w.Code, w.Body)
	}
	if w := from(h, here, "DELETE", path+"/"+devices[0].ID, "", ""); w.Code != http.StatusNotFound {
		t.Errorf("disconnect twice: %d", w.Code)
	}
	if v := whoFor(t, h, phone, a); v.Role != RoleNone {
		t.Errorf("disconnected device: %+v", v)
	}
	if v := whoFor(t, h, other, b); v.Role != RoleMusician {
		t.Errorf("the other device: %+v", v)
	}
	a = open(phone, g.Token, "") // the link was kept

	// With a new link, the old one opens nothing; the other device stays.
	devices = accessOf(t, h, here, "").Grants[0].Devices
	from(h, here, "DELETE", path+"/"+devices[1].ID+"?new_link=true", "", "")
	if v := whoFor(t, h, phone, a); v.Role != RoleNone {
		t.Errorf("disconnected device: %+v", v)
	}
	if w := from(h, phone, "GET", "/a/"+g.Token, "", ""); w.Code != http.StatusForbidden {
		t.Errorf("the old link: %d", w.Code)
	}
	if v := whoFor(t, h, other, b); v.Role != RoleMusician {
		t.Errorf("the other device after the new link: %+v", v)
	}

	// The whole person.
	link := accessOf(t, h, here, "").Grants[0].Token
	open(phone, link, "")
	if w := from(h, here, "DELETE", path, "", ""); w.Code != http.StatusNoContent {
		t.Errorf("disconnect all: %d", w.Code)
	}
	if n := len(accessOf(t, h, here, "").Grants[0].Devices); n != 0 {
		t.Errorf("%d devices left", n)
	}
	if w := from(h, here, "DELETE", "/api/access/nope/devices", "", ""); w.Code != http.StatusNotFound {
		t.Errorf("unknown access: %d", w.Code)
	}

	// Leaving, or opening somebody else's link, ends the device.
	a = open(phone, link, "")
	from(h, phone, "POST", "/api/logout", `{}`, a)
	ana, _ := api.acc.add("Ana", RoleViewer, 0)
	b = open(other, link, "")
	open(other, ana.Token, b)
	st := accessOf(t, h, here, "")
	if len(st.Grants[0].Devices) != 0 || len(st.Grants[1].Devices) != 1 {
		t.Errorf("after leaving: %+v", st.Grants)
	}
}

// An engineer on a link disconnects their other devices, not the one in use.
func TestDisconnectOthers(t *testing.T) {
	api, h, _ := linkServer(t)
	g, _ := api.acc.add("Tablet", RoleEngineer, 0)
	a := cookieOf(from(h, phone, "GET", "/a/"+g.Token, "", ""))
	b := cookieOf(from(h, other, "GET", "/a/"+g.Token, "", ""))
	if w := from(h, phone, "DELETE", "/api/access/"+g.ID+"/devices?new_link=true", "", a); w.Code != http.StatusNoContent {
		t.Fatalf("disconnect: %d", w.Code)
	}
	st := accessOf(t, h, phone, a)
	if st.Current != g.ID || len(st.Grants[1].Devices) != 1 || st.CurrentDevice != st.Grants[1].Devices[0].ID {
		t.Errorf("after: %+v", st)
	}
	if v := whoFor(t, h, other, b); v.Role != RoleNone {
		t.Errorf("the other device: %+v", v)
	}
}

// A phone that opened its link with an older tabula holds the link's token:
// it stays connected and becomes a device.
func TestAdoptDevice(t *testing.T) {
	api, h, g := linkServer(t)
	w := from(h, phone, "GET", "/api/whoami", "", g.Token)
	own := cookieOf(w)
	if own == "" || !strings.Contains(w.Body.String(), `"musician"`) {
		t.Fatalf("not adopted: %d %s", w.Code, w.Body)
	}
	if v := whoFor(t, h, phone, own); v.Role != RoleMusician {
		t.Errorf("adopted: %+v", v)
	}
	if n := len(api.acc.snapshot().Grants[0].Devices); n != 1 {
		t.Errorf("%d devices", n)
	}
	remote(h, "GET", "/api/whoami", "", g.Token) // a script, no browser
	if n := len(api.acc.snapshot().Grants[0].Devices); n != 1 {
		t.Errorf("a script became a device")
	}
}

func TestDeviceLastUse(t *testing.T) {
	api, h, g := linkServer(t)
	a := cookieOf(from(h, phone, "GET", "/a/"+g.Token, "", ""))
	seen := func() time.Time { return api.acc.snapshot().Grants[0].Devices[0].Seen }
	c := caller{Grant: &g, Device: api.acc.snapshot().Grants[0].Devices[0].ID}
	t0 := seen()
	api.acc.used(c, t0.Add(seenEvery/2))
	if !seen().Equal(t0) {
		t.Error("written again within the hour")
	}
	api.acc.used(c, t0.Add(2*seenEvery))
	if !seen().Equal(t0.Add(2 * seenEvery)) {
		t.Errorf("last use %v", seen())
	}

	// a full list drops the device unused for the longest
	api.acc.used(c, t0.Add(10*seenEvery))
	for i := range maxDevices {
		if _, _, err := api.acc.addDevice(g.ID, "x", t0.Add(time.Duration(i)*time.Second)); err != nil {
			t.Fatal(err)
		}
	}
	if n := len(api.acc.snapshot().Grants[0].Devices); n != maxDevices {
		t.Errorf("%d devices", n)
	}
	if v := whoFor(t, h, phone, a); v.Role != RoleMusician {
		t.Error("the device used last was dropped")
	}
}

// Disconnecting a device ends its open page and no other.
func TestDisconnectEndsStream(t *testing.T) {
	api, h, g := linkServer(t)
	ts := httptest.NewServer(h)
	t.Cleanup(ts.Close) // after the streams are closed: it waits for them
	stream := func(token string) <-chan struct{} {
		t.Helper()
		req, _ := http.NewRequest("GET", ts.URL+"/api/events", nil)
		req.AddCookie(&http.Cookie{Name: accessCookie, Value: token})
		resp, err := http.DefaultClient.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		t.Cleanup(func() { resp.Body.Close() })
		sc := bufio.NewScanner(resp.Body)
		sc.Scan() // the stream is registered once it says something
		ended := make(chan struct{})
		go func() {
			for sc.Scan() {
			}
			close(ended)
		}()
		return ended
	}
	a, _, _ := api.acc.addDevice(g.ID, "phone", time.Now())
	b, _, _ := api.acc.addDevice(g.ID, "tablet", time.Now())
	first, second, old := stream(a), stream(b), stream(g.Token)
	d := api.acc.snapshot().Grants[0].Devices
	if v := api.hub.online(); v.Grants[g.ID].Streams != 3 || v.Devices[d[0].ID].Streams != 1 {
		t.Errorf("online: %+v", v)
	}
	from(h, here, "DELETE", "/api/access/"+g.ID+"/devices/"+d[0].ID, "", "")
	for name, ended := range map[string]<-chan struct{}{"the device's": first, "the one with the link's token": old} {
		select {
		case <-ended:
		case <-time.After(2 * time.Second):
			t.Errorf("%s stream is still open", name)
		}
	}
	select {
	case <-second:
		t.Error("the other device's stream ended")
	default:
	}
	v := api.hub.online()
	if _, ok := v.Devices[d[0].ID]; ok || v.Grants[g.ID].Streams != 1 || v.Devices[d[1].ID].Streams != 1 {
		t.Errorf("online after: %+v", v)
	}
}
