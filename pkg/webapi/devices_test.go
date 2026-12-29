package webapi

import (
	"bufio"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"
)

// linkServer is a server with an access file and one person, Theo.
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

// scan opens a code on a browser and taps Connect; it returns the browser's
// cookie, "" when it kept the one it had.
func scan(t *testing.T, h http.Handler, addr, code, cookie string) string {
	t.Helper()
	page := from(h, addr, "GET", "/a/"+code, "", cookie)
	if page.Code == http.StatusSeeOther {
		return cookieOf(page)
	}
	if page.Code != http.StatusOK || !strings.Contains(page.Body.String(), "<form") {
		t.Fatalf("open the code: %d %s", page.Code, page.Body)
	}
	w := tap(h, addr, code, cookie, page)
	if w.Code != http.StatusSeeOther {
		t.Fatalf("connect: %d %s", w.Code, w.Body)
	}
	return cookieOf(w)
}

// tap sends the form of a code's page with the cookie the page set.
func tap(h http.Handler, addr, code, cookie string, page *httptest.ResponseRecorder) *httptest.ResponseRecorder {
	req := httptest.NewRequest("POST", "/a/"+code, nil)
	req.RemoteAddr, req.Host = addr, "192.0.2.1:8033"
	req.Header.Set("User-Agent", "Mozilla/5.0 (X11; Linux x86_64; rv:140.0) Gecko/20100101 Firefox/140.0")
	for _, c := range page.Result().Cookies() {
		req.AddCookie(c)
	}
	if cookie != "" {
		req.AddCookie(&http.Cookie{Name: accessCookie, Value: cookie})
	}
	w := httptest.NewRecorder()
	h.ServeHTTP(w, req)
	return w
}

// typed sends digits from the page a device without a camera opens.
func typed(h http.Handler, addr, digits string) *httptest.ResponseRecorder {
	req := httptest.NewRequest("POST", "/c", strings.NewReader("digits="+url.QueryEscape(digits)))
	req.RemoteAddr, req.Host = addr, "192.0.2.1:8033"
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	w := httptest.NewRecorder()
	h.ServeHTTP(w, req)
	return w
}

func TestTypedCode(t *testing.T) {
	api, h, g := linkServer(t)
	digits := g.Invite.Digits
	if len(digits) != inviteDigits {
		t.Fatalf("digits %q", digits)
	}
	if w := from(h, phone, "GET", "/c", "", ""); w.Code != http.StatusOK || !strings.Contains(w.Body.String(), "<form") {
		t.Errorf("the page to type: %d", w.Code)
	}
	for range 3 { // typing uses nothing up; spaces are fine
		w := typed(h, phone, digits[:4]+" "+digits[4:])
		if w.Code != http.StatusSeeOther || w.Header().Get("Location") != "/a/"+g.Invite.Token {
			t.Fatalf("typed: %d %v", w.Code, w.Header())
		}
	}
	scan(t, h, phone, g.Invite.Token, "")
	if w := typed(h, phone, digits); w.Code != http.StatusForbidden {
		t.Errorf("typed once used: %d", w.Code)
	}

	// Too old, or voided by a disconnection.
	v, _, _ := api.acc.invite(g.ID, time.Now())
	if _, ok := api.acc.tokenOf(v.Digits, time.Now().Add(inviteFor)); ok {
		t.Error("old digits still work")
	}
	from(h, here, "DELETE", "/api/access/"+g.ID+"/devices", "", "")
	if _, ok := api.acc.tokenOf(v.Digits, time.Now()); ok {
		t.Error("the digits still work after disconnecting")
	}
	if _, ok := api.acc.tokenOf("", time.Now()); ok {
		t.Error("no digits work")
	}
}

func TestTypedCodeGuessing(t *testing.T) {
	api, h, g := linkServer(t)
	wrong := "00000000"
	if g.Invite.Digits == wrong {
		wrong = "00000001"
	}
	for _, slip := range []string{"", "1234", "abcdefgh", "123456789"} {
		if w := typed(h, phone, slip); w.Code != http.StatusBadRequest {
			t.Errorf("%q: %d", slip, w.Code)
		}
	}
	for range maxFails {
		if w := typed(h, phone, wrong); w.Code != http.StatusForbidden {
			t.Fatalf("wrong: %d", w.Code)
		}
	}
	if w := typed(h, phone, g.Invite.Digits); w.Code != http.StatusTooManyRequests || w.Header().Get("Retry-After") == "" {
		t.Errorf("the right one after too many: %d", w.Code)
	}
	if w := typed(h, other, g.Invite.Digits); w.Code != http.StatusSeeOther {
		t.Errorf("another device: %d", w.Code)
	}
	// All devices together; the QR code and the password are not held up.
	now := time.Now()
	for i := range globalFails {
		api.tryDigits(fmt.Sprint("198.51.100.", i), wrong, now)
	}
	if w := typed(h, "192.0.2.77:5000", g.Invite.Digits); w.Code != http.StatusTooManyRequests {
		t.Errorf("a new device during an attack: %d", w.Code)
	}
	if d := api.limiter.wait("192.0.2.77", false, now); d != 0 {
		t.Errorf("passwords wait %v too", d)
	}
	scan(t, h, phone, g.Invite.Token, "")
}

// A burst of tries at once is counted before it is checked: the limit for
// all devices together holds, for a right code too.
func TestTypedCodeBurst(t *testing.T) {
	_, h, g := linkServer(t)
	wrong := "00000000"
	if g.Invite.Digits == wrong {
		wrong = "00000001"
	}
	var wg sync.WaitGroup
	var checked, refused atomic.Int32
	for i := range 200 {
		wg.Go(func() {
			switch typed(h, fmt.Sprintf("198.51.100.%d:5000", i), wrong).Code {
			case http.StatusForbidden:
				checked.Add(1)
			case http.StatusTooManyRequests:
				refused.Add(1)
			}
		})
	}
	wg.Wait()
	if checked.Load() != globalFails || refused.Load() != 200-globalFails {
		t.Errorf("%d checked, %d refused", checked.Load(), refused.Load())
	}
	if w := typed(h, phone, g.Invite.Digits); w.Code != http.StatusTooManyRequests {
		t.Errorf("a right code past the limit: %d", w.Code)
	}
}

// The machine running tabula is within the limit for all devices together,
// unlike for passwords: behind a proxy on it, every device looks local.
func TestTypedCodeLocal(t *testing.T) {
	api, h, g := linkServer(t)
	wrong := "00000000"
	if g.Invite.Digits == wrong {
		wrong = "00000001"
	}
	now := time.Now()
	for i := range globalFails - maxFails {
		api.tryDigits(fmt.Sprint("198.51.100.", i), wrong, now)
	}
	for range maxFails - 1 {
		if w := typed(h, here, wrong); w.Code != http.StatusForbidden {
			t.Fatalf("wrong, from this machine: %d", w.Code)
		}
	}
	if w := typed(h, here, g.Invite.Digits); w.Code != http.StatusSeeOther {
		t.Errorf("right, below the limits: %d", w.Code)
	}
	typed(h, phone, wrong) // the last one for all: this machine's tries were counted
	for _, addr := range []string{here, other} {
		if w := typed(h, addr, g.Invite.Digits); w.Code != http.StatusTooManyRequests {
			t.Errorf("%s past the limit: %d", addr, w.Code)
		}
	}
}

func newCode(t *testing.T, h http.Handler, id string) string {
	t.Helper()
	w := from(h, here, "POST", "/api/access/"+id+"/invite", "", "")
	var v Invite
	json.Unmarshal(w.Body.Bytes(), &v)
	if w.Code != http.StatusOK || v.Token == "" {
		t.Fatalf("new code: %d %s", w.Code, w.Body)
	}
	return v.Token
}

func TestCodeConnectsOneDevice(t *testing.T) {
	api, h, g := linkServer(t)
	code := g.Invite.Token
	if newCode(t, h, g.ID) != code {
		t.Error("the code still waiting was replaced")
	}
	// Opening it uses nothing up: a preview does that by itself.
	for range 3 {
		if w := from(h, other, "GET", "/a/"+code, "", ""); w.Code != http.StatusOK || cookieOf(w) != "" {
			t.Fatalf("preview: %d", w.Code)
		}
	}
	// With "no-referrer", browsers send the form with "Origin: null", which is refused.
	if p := from(h, phone, "GET", "/a/"+code, "", "").Header().Get("Referrer-Policy"); p != "same-origin" {
		t.Errorf("Referrer-Policy %q", p)
	}
	first, second := from(h, phone, "GET", "/a/"+code, "", ""), from(h, other, "GET", "/a/"+code, "", "")
	w := tap(h, phone, code, "", first)
	a := cookieOf(w)
	if w.Code != http.StatusSeeOther || whoFor(t, h, phone, a).Role != RoleMusician {
		t.Fatalf("connect: %d %s", w.Code, w.Body)
	}
	// Somebody who had the page open too comes too late.
	if w := tap(h, other, code, "", second); w.Code != http.StatusForbidden || cookieOf(w) != "" {
		t.Errorf("second device: %d", w.Code)
	}
	// The first one trying again (its answer was lost) is the same device.
	if w := tap(h, phone, code, "", first); w.Code != http.StatusSeeOther || cookieOf(w) != a {
		t.Errorf("tapped twice: %d", w.Code)
	}
	st := accessOf(t, h, here, "").Grants[0]
	if len(st.Devices) != 1 || st.Invite != nil || st.Token != "" {
		t.Errorf("after: %+v", st)
	}

	// Once disconnected, trying the used code again brings nothing back.
	from(h, here, "DELETE", "/api/access/"+g.ID+"/devices/"+st.Devices[0].ID, "", "")
	if w := tap(h, phone, code, "", first); w.Code != http.StatusForbidden {
		t.Errorf("a used code after disconnecting: %d", w.Code)
	}
	a = scan(t, h, phone, newCode(t, h, g.ID), "")

	// A device of Theo opening Theo's next code leaves it for another one.
	code = newCode(t, h, g.ID)
	if w := from(h, phone, "GET", "/a/"+code, "", a); w.Code != http.StatusSeeOther {
		t.Errorf("already connected: %d", w.Code)
	}
	if b := scan(t, h, other, code, ""); whoFor(t, h, other, b).Role != RoleMusician {
		t.Error("the code was used up by a device connected already")
	}

	// Too old.
	code = newCode(t, h, g.ID)
	api.acc.mu.Lock()
	api.acc.data.Grants[0].Invite.Expires = time.Now().Add(-time.Second)
	api.acc.mu.Unlock()
	if w := from(h, phone, "POST", "/a/"+code, "", ""); w.Code != http.StatusForbidden {
		t.Errorf("old code: %d", w.Code)
	}
	next := newCode(t, h, g.ID)
	if next == code {
		t.Error("an old code is given again")
	}

	// A cookie of another shape than ours is not taken as the device's.
	req := httptest.NewRequest("POST", "/a/"+next, nil)
	req.Host = "192.0.2.1:8033"
	weak := strings.Repeat("=", 32)
	req.AddCookie(&http.Cookie{Name: inviteCookie, Value: weak})
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if c := cookieOf(rec); c == "" || c == weak {
		t.Errorf("the device's cookie: %q", c)
	}

	// The engineer's own browser is warned, not connected in passing.
	if w := from(h, here, "GET", "/a/"+newCode(t, h, g.ID), "", ""); !strings.Contains(w.Body.String(), "engineer&#39;s browser") {
		t.Errorf("the engineer opens a code: %s", w.Body)
	}
}

// Two devices tapping Connect at the same moment: one is connected.
func TestCodeRace(t *testing.T) {
	api, h, g := linkServer(t)
	var wg sync.WaitGroup
	var won atomic.Int32
	for range 20 {
		wg.Go(func() {
			if from(h, phone, "POST", "/a/"+g.Invite.Token, "", "").Code == http.StatusSeeOther {
				won.Add(1)
			}
		})
	}
	wg.Wait()
	if n := len(api.acc.snapshot().Grants[0].Devices); won.Load() != 1 || n != 1 {
		t.Errorf("%d connected, %d devices", won.Load(), n)
	}
}

func TestDevices(t *testing.T) {
	api, h, g := linkServer(t)
	a, b := scan(t, h, phone, g.Invite.Token, ""), scan(t, h, other, newCode(t, h, g.ID), "")
	if v := whoFor(t, h, phone, a); a == b || v.Role != RoleMusician || v.Bus != 3 || !v.Link || v.Session {
		t.Errorf("a device: %+v", v)
	}
	devices := accessOf(t, h, here, "").Grants[0].Devices
	if len(devices) != 2 || devices[0].Name != "Firefox on Linux" || devices[0].Seen.IsZero() {
		t.Fatalf("devices: %+v", devices)
	}
	data, _ := os.ReadFile(api.acc.path)
	if strings.Contains(string(data), a) || strings.Contains(string(data), "192.0.2.10") {
		t.Errorf("the file holds a device's cookie or address: %s", data)
	}

	// Only the engineer disconnects or makes codes. One device goes, the
	// other stays; the code waiting goes too.
	path := "/api/access/" + g.ID + "/devices"
	if w := from(h, phone, "DELETE", path, "", a); w.Code != http.StatusForbidden {
		t.Errorf("a musician disconnects: %d", w.Code)
	}
	if w := from(h, phone, "POST", "/api/access/"+g.ID+"/invite", "", a); w.Code != http.StatusForbidden {
		t.Errorf("a musician makes a code: %d", w.Code)
	}
	code := newCode(t, h, g.ID)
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
	if w := from(h, phone, "GET", "/a/"+code, "", ""); w.Code != http.StatusForbidden {
		t.Errorf("the code after disconnecting: %d", w.Code)
	}

	// The whole person.
	scan(t, h, phone, newCode(t, h, g.ID), "")
	if w := from(h, here, "DELETE", path, "", ""); w.Code != http.StatusNoContent {
		t.Errorf("disconnect all: %d", w.Code)
	}
	if n := len(accessOf(t, h, here, "").Grants[0].Devices); n != 0 {
		t.Errorf("%d devices left", n)
	}
	for _, r := range [][2]string{{"DELETE", "devices"}, {"POST", "invite"}} {
		if w := from(h, here, r[0], "/api/access/nope/"+r[1], "", ""); w.Code != http.StatusNotFound {
			t.Errorf("unknown person, %s: %d", r[1], w.Code)
		}
	}

	// Leaving, or using somebody else's code, ends the device.
	a = scan(t, h, phone, newCode(t, h, g.ID), "")
	from(h, phone, "POST", "/api/logout", `{}`, a)
	ana, _ := api.acc.add("Ana", RoleViewer, 0)
	b = scan(t, h, other, newCode(t, h, g.ID), "")
	scan(t, h, other, ana.Invite.Token, b)
	st := accessOf(t, h, here, "")
	if len(st.Grants[0].Devices) != 0 || len(st.Grants[1].Devices) != 1 {
		t.Errorf("after leaving: %+v", st.Grants)
	}
}

// An engineer disconnects their other devices, not the one in use.
func TestDisconnectOthers(t *testing.T) {
	api, h, _ := linkServer(t)
	g, _ := api.acc.add("Tablet", RoleEngineer, 0)
	a := scan(t, h, phone, g.Invite.Token, "")
	b := scan(t, h, other, newCode(t, h, g.ID), "")
	if w := from(h, phone, "DELETE", "/api/access/"+g.ID+"/devices", "", a); w.Code != http.StatusNoContent {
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

// A phone connected by an older tabula holds its link's secret: it stays
// connected and becomes a device, but the link connects nobody any more.
func TestAdoptDevice(t *testing.T) {
	api, h, g := linkServer(t)
	const secret = "the-link-of-an-older-tabula"
	api.acc.data.Grants[0].Token = secret
	api.acc.saveLocked()
	api.SetAccessFile(api.acc.path) // as this tabula starting on the older one's file
	if st := accessOf(t, h, here, "").Grants[0]; time.Until(st.TokenUntil) < oldLinkFor-time.Minute || st.Token != "" {
		t.Errorf("the old link: %+v", st)
	}
	if w := from(h, other, "GET", "/a/"+secret, "", ""); w.Code != http.StatusForbidden {
		t.Errorf("the old link: %d", w.Code)
	}
	w := from(h, phone, "GET", "/api/whoami", "", secret)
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
	// A script holding the secret is no device, but its use shows.
	remote(h, "GET", "/api/whoami", "", secret)
	if st := accessOf(t, h, here, "").Grants[0]; len(st.Devices) != 1 || st.Seen.IsZero() {
		t.Errorf("a script with the old secret: %+v", st)
	}

	refused := func(what string) {
		t.Helper()
		if w := from(h, phone, "GET", "/api/record", "", secret); w.Code != http.StatusForbidden {
			t.Errorf("the old secret %s: %d", what, w.Code)
		}
		if st := accessOf(t, h, here, "").Grants[0]; !st.TokenUntil.IsZero() {
			t.Errorf("still shown %s: %+v", what, st)
		}
	}
	old := func(until time.Time) {
		api.acc.mu.Lock()
		api.acc.data.Grants[0].Token, api.acc.data.Grants[0].TokenUntil = secret, until
		api.acc.mu.Unlock()
	}
	old(time.Now().Add(-time.Second))
	refused("past its end")

	old(time.Now().Add(time.Hour))
	if w := from(h, here, "DELETE", "/api/access/"+g.ID+"/old-link", "", ""); w.Code != http.StatusNoContent {
		t.Errorf("end the old link: %d", w.Code)
	}
	refused("once ended")
	if v := whoFor(t, h, phone, own); v.Role != RoleMusician {
		t.Errorf("the device after ending the old link: %+v", v)
	}

	// Disconnecting one device of two ends it too.
	old(time.Now().Add(time.Hour))
	api.acc.addDevice(g.ID, "tablet", time.Now())
	d := api.acc.snapshot().Grants[0].Devices
	from(h, here, "DELETE", "/api/access/"+g.ID+"/devices/"+d[1].ID, "", "")
	refused("after disconnecting a device")
}

func TestDeviceLastUse(t *testing.T) {
	api, h, g := linkServer(t)
	a := scan(t, h, phone, g.Invite.Token, "")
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
	api.acc.data.Grants[0].Token, api.acc.data.Grants[0].TokenUntil = "old", time.Now().Add(time.Hour) // of a phone connected by an older tabula
	first, second, old := stream(a), stream(b), stream("old")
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
