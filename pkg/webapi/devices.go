package webapi

import (
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/base64"
	"encoding/hex"
	"errors"
	"fmt"
	"html"
	"math"
	"math/big"
	"net/http"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"time"
)

// The devices of a person. The engineer shows a code (a QR code on the
// Access page) for each device to connect: it connects one, which gets a
// cookie of its own, and is used up. The engineer sees the devices apart and
// disconnects one without the others.

// Device is a browser connected with a code.
type Device struct {
	ID      string    `json:"id"`
	Name    string    `json:"name"`           // the browser and its system, never its address
	Hash    string    `json:"hash,omitempty"` // of its cookie; stays in the access file
	Created time.Time `json:"created"`
	Seen    time.Time `json:"seen"` // last use, right to within seenEvery
}

// Invite is a code that connects one device of a person: the link /a/<token>.
type Invite struct {
	Token   string    `json:"token"`
	Digits  string    `json:"digits"` // the same code, to type on /c when the device cannot scan
	Expires time.Time `json:"expires"`
	Left    int       `json:"left,omitempty"` // seconds, as sent: the browser's clock may be wrong
}

const (
	// inviteFor is how long a code waits for its device: the engineer shows
	// it to the person, and a photo of the screen must not be good for long.
	inviteFor = 15 * time.Minute
	// inviteAgain is the time left below which a code asked for again is a
	// new one.
	inviteAgain = 5 * time.Minute
	// oldLinkFor is how long the secret of an older tabula's link is still
	// accepted from the phones that hold it.
	oldLinkFor = 30 * 24 * time.Hour
)

// hasToken tells whether g's token is accepted from a browser.
func (g *Grant) hasToken(now time.Time) bool {
	return g.Token != "" && (g.Session || now.Before(g.TokenUntil))
}

const inviteDigits = 8

// newInviteLocked makes a code; its digits are no other waiting code's.
func (a *access) newInviteLocked(now time.Time) *Invite {
	digits := ""
	for digits == "" || a.byDigitsLocked(digits, now) != nil {
		n, err := rand.Int(rand.Reader, big.NewInt(100_000_000))
		if err != nil {
			panic(err) // crypto/rand does not fail
		}
		digits = fmt.Sprintf("%0*d", inviteDigits, n)
	}
	return &Invite{Token: randomString(18, base64.RawURLEncoding.EncodeToString), Digits: digits, Expires: now.Add(inviteFor).UTC().Truncate(time.Second)}
}

func (v *Invite) valid(now time.Time) bool { return v != nil && now.Before(v.Expires) }

// view is the code as the engineer's page gets it, nil when too old.
func (v *Invite) view(now time.Time) *Invite {
	if !v.valid(now) {
		return nil
	}
	return &Invite{Token: v.Token, Digits: v.Digits, Expires: v.Expires, Left: int(v.Expires.Sub(now).Seconds())}
}

const (
	// seenEvery limits how often using an access writes the access file.
	seenEvery = time.Hour
	// maxDevices is how many devices a person keeps: beyond, the one unused
	// for the longest goes (a browser that forgets its cookies is a new
	// device each time).
	maxDevices = 50
)

func hashToken(token string) string {
	sum := sha256.Sum256([]byte(token))
	return hex.EncodeToString(sum[:])
}

// deviceToken is what newDeviceToken makes: another value is not one of ours.
var deviceToken = regexp.MustCompile(`^[A-Za-z0-9_-]{32}$`)

func newDeviceToken() string { return randomString(24, base64.RawURLEncoding.EncodeToString) }

// invite returns the code waiting for a device of the person id, a new one
// if there is none or it is about to be too old.
func (a *access) invite(id string, now time.Time) (Invite, bool, error) {
	a.mu.Lock()
	defer a.mu.Unlock()
	g := a.grantLocked(id)
	if g == nil || g.Session {
		return Invite{}, false, nil
	}
	if g.Invite.valid(now.Add(inviteAgain)) && g.Invite.Digits != "" {
		return *g.Invite, true, nil
	}
	g.Invite = a.newInviteLocked(now)
	return *g.Invite, true, a.saveLocked()
}

// byInvite finds the person a code is for.
func (a *access) byInvite(token string, now time.Time) (Grant, bool) {
	a.mu.Lock()
	defer a.mu.Unlock()
	if g := a.inviteLocked(token, now); g != nil {
		return Grant{ID: g.ID, Name: g.Name, Role: g.Role, Bus: g.Bus}, true
	}
	return Grant{}, false
}

func (a *access) inviteLocked(token string, now time.Time) *Grant {
	for i := range a.data.Grants {
		g := &a.data.Grants[i]
		if g.Invite.valid(now) && subtle.ConstantTimeCompare([]byte(g.Invite.Token), []byte(token)) == 1 {
			return g
		}
	}
	return nil
}

func (a *access) byDigitsLocked(digits string, now time.Time) *Invite {
	var found *Invite
	for i := range a.data.Grants {
		if v := a.data.Grants[i].Invite; v.valid(now) && v.Digits != "" && subtle.ConstantTimeCompare([]byte(v.Digits), []byte(digits)) == 1 {
			found = v
		}
	}
	return found
}

// tokenOf finds the code with these digits.
func (a *access) tokenOf(digits string, now time.Time) (string, bool) {
	a.mu.Lock()
	defer a.mu.Unlock()
	if v := a.byDigitsLocked(digits, now); v != nil {
		return v.Token, true
	}
	return "", false
}

// useInvite uses a code up: the browser holding cookie becomes a device of
// the person it is for. ok is false when the code is used or too old.
func (a *access) useInvite(token, cookie, name string, now time.Time) (g Grant, device, dropped string, ok bool, err error) {
	a.mu.Lock()
	defer a.mu.Unlock()
	p := a.inviteLocked(token, now)
	if p == nil {
		return Grant{}, "", "", false, nil
	}
	p.Invite = nil
	dropped = p.addDevice(cookie, name, now)
	return Grant{ID: p.ID, Name: p.Name, Role: p.Role, Bus: p.Bus}, p.Devices[len(p.Devices)-1].ID, dropped, true, a.saveLocked()
}

// byCookie finds the access a cookie gives, and the device it was made for:
// "" for a session, or for a cookie holding the secret of a link (made by a
// tabula older than the devices).
func (a *access) byCookie(token string) (g Grant, device string, ok bool) {
	if g, ok := a.byToken(token); ok {
		return g, "", true
	}
	hash := []byte(hashToken(token))
	a.mu.Lock()
	defer a.mu.Unlock()
	for _, g := range a.data.Grants {
		for _, d := range g.Devices {
			if subtle.ConstantTimeCompare([]byte(d.Hash), hash) == 1 {
				g.Devices = nil // shared with the list: read under the lock only
				return g, d.ID, true
			}
		}
	}
	return Grant{}, "", false
}

// grantLocked returns the access id, to change it.
func (a *access) grantLocked(id string) *Grant {
	for i := range a.data.Grants {
		if a.data.Grants[i].ID == id {
			return &a.data.Grants[i]
		}
	}
	return nil
}

// addDevice adds the device holding cookie to a person. It returns the
// device that had to go to make room, if any.
func (g *Grant) addDevice(cookie, name string, now time.Time) (dropped string) {
	if len(g.Devices) >= maxDevices {
		oldest := 0
		for i, d := range g.Devices {
			if d.Seen.Before(g.Devices[oldest].Seen) {
				oldest = i
			}
		}
		dropped = g.Devices[oldest].ID
		g.Devices = slices.Delete(g.Devices, oldest, oldest+1)
	}
	now = now.UTC().Truncate(time.Second)
	g.Devices = append(g.Devices, Device{
		ID: randomString(6, hex.EncodeToString), Name: name, Hash: hashToken(cookie), Created: now, Seen: now,
	})
	return dropped
}

// addDevice adds a device to the person id, without a code. It returns the
// device's cookie and the device that had to go to make room, if any.
func (a *access) addDevice(id, name string, now time.Time) (cookie, dropped string, err error) {
	a.mu.Lock()
	defer a.mu.Unlock()
	g := a.grantLocked(id)
	if g == nil {
		return "", "", errors.New("no such access")
	}
	cookie = newDeviceToken()
	dropped = g.addDevice(cookie, name, now)
	return cookie, dropped, a.saveLocked()
}

// removeDevices removes the devices of the person id that match says. With
// revoke, the code waiting for a device and the secret of an old link go
// too, so that none of them comes back that way. It returns the devices removed.
func (a *access) removeDevices(id string, match func(Device) bool, revoke bool) (removed []string, found bool, err error) {
	a.mu.Lock()
	defer a.mu.Unlock()
	g := a.grantLocked(id)
	if g == nil || g.Session {
		return nil, false, nil
	}
	var kept []Device
	for _, d := range g.Devices {
		if match(d) {
			removed = append(removed, d.ID)
		} else {
			kept = append(kept, d)
		}
	}
	g.Devices = kept
	if revoke {
		g.Invite = nil
		g.Token, g.TokenUntil = "", time.Time{}
	}
	return removed, true, a.saveLocked()
}

// used notes that a caller's device or session was used now, or an old link
// by a browser that is not a device.
func (a *access) used(c caller, now time.Time) error {
	if c.Grant == nil {
		return nil
	}
	a.mu.Lock()
	defer a.mu.Unlock()
	g := a.grantLocked(c.Grant.ID)
	if g == nil {
		return nil // ended since
	}
	seen := &g.Seen
	if c.Device != "" {
		i := slices.IndexFunc(g.Devices, func(d Device) bool { return d.ID == c.Device })
		if i < 0 {
			return nil
		}
		seen = &g.Devices[i].Seen
	}
	if now.Sub(*seen) < seenEvery {
		return nil
	}
	*seen = now.UTC().Truncate(time.Second)
	return a.saveLocked()
}

// noteUse is used for a request: failing to write it down must not fail it.
func (s *Server) noteUse(c caller) {
	if err := s.acc.used(c, time.Now()); err != nil {
		s.log.Warn("access file", "err", err)
	}
}

// signedInAs hands a browser its cookie; r then reads as signed in with it.
func signedInAs(w http.ResponseWriter, r *http.Request, cookie string) {
	setAccessCookie(w, r, cookie)
	r.Header.Del("Cookie")
	r.AddCookie(&http.Cookie{Name: accessCookieName(r), Value: cookie})
}

// adoptDevice gives a cookie of its own to a browser holding the secret of
// a link, as an older tabula set it: it stays connected.
func (s *Server) adoptDevice(w http.ResponseWriter, r *http.Request) {
	c := s.callerOf(r)
	if !adoptable(c, r) {
		return
	}
	cookie, dropped, err := s.acc.addDevice(c.Grant.ID, browserName(r), time.Now())
	if err != nil {
		s.log.Warn("access file", "err", err)
		return
	}
	s.dropped(c.Grant.ID, dropped)
	signedInAs(w, r, cookie)
}

// adoptable tells whether a caller is a browser with the secret of an old
// link, and no cookie of its own yet.
func adoptable(c caller, r *http.Request) bool {
	return c.Grant != nil && !c.Grant.Session && c.Device == "" && strings.HasPrefix(r.UserAgent(), "Mozilla/")
}

func (s *Server) dropped(grant, device string) {
	if device != "" {
		s.hub.kickDevices(grant, []string{device})
	}
}

// addInvite makes the code that connects one more device of a person, or
// gives the one still waiting.
func (s *Server) addInvite(w http.ResponseWriter, r *http.Request) {
	v, ok, err := s.acc.invite(r.PathValue("id"), time.Now())
	switch {
	case err != nil:
		httpError(w, http.StatusInternalServerError, err)
	case !ok:
		httpError(w, http.StatusNotFound, errors.New("no such person"))
	default:
		writeJSON(w, http.StatusOK, v.view(time.Now()))
	}
}

// inviteCookie holds, on the page of a code only, the cookie the browser
// gets once connected: if the answer is lost on the way (a second tap, a bad
// Wi-Fi), trying again finds the device made the first time.
const inviteCookie = "tabula_invite"

// invited answers a browser that is connected already: with this very code,
// or as a device of the person the code is for.
func (s *Server) invited(w http.ResponseWriter, r *http.Request) bool {
	if ck, err := r.Cookie(inviteCookieName(r)); err == nil {
		if g, device, ok := s.acc.byCookie(ck.Value); ok && device != "" {
			setAccessCookie(w, r, ck.Value)
			openPage(w, r, g.Role)
			return true
		}
	}
	c := callerFrom(r)
	if g, ok := s.acc.byInvite(r.PathValue("token"), time.Now()); ok && c.Device != "" && c.Grant.ID == g.ID {
		openPage(w, r, g.Role)
		return true
	}
	return false
}

// openPage opens the page of a role.
func openPage(w http.ResponseWriter, r *http.Request, role Role) {
	target := "/#/mixer"
	if role == RoleMusician {
		target = "/#/mix"
	}
	http.Redirect(w, r, target, http.StatusSeeOther)
}

// getInvite shows the page of a code, with a button that connects the
// device. Opening it uses nothing up: a phone or a messaging app may open a
// link by itself to show a preview.
func (s *Server) getInvite(w http.ResponseWriter, r *http.Request) {
	if s.invited(w, r) {
		return
	}
	g, ok := s.acc.byInvite(r.PathValue("token"), time.Now())
	if !ok {
		usedInvite(w)
		return
	}
	if ck, err := r.Cookie(inviteCookieName(r)); err != nil || !deviceToken.MatchString(ck.Value) {
		http.SetCookie(w, &http.Cookie{Name: inviteCookieName(r), Value: newDeviceToken(), Path: r.URL.Path, MaxAge: 3600,
			HttpOnly: true, Secure: r.TLS != nil, SameSite: http.SameSiteLaxMode})
	}
	what := map[Role]string{RoleMusician: "their in-ear mix", RoleViewer: "to watch the console", RoleEngineer: "full control of the console"}[g.Role]
	name := html.EscapeString(g.Name)
	if c := callerFrom(r); c.Role == RoleEngineer && (c.Local || c.Grant != nil) {
		invitePage(w, http.StatusOK, `<h1>This is the engineer&#39;s browser</h1><p>Scan the code with the device of `+name+` instead.</p>`+
			`<p class="muted">Connecting here signs the engineer out of this browser: it becomes a device of `+name+`.</p>`+
			`<form method="post"><button class="other">Connect here anyway</button></form>`)
		return
	}
	invitePage(w, http.StatusOK, `<h1>`+name+`</h1><p>Connect this device: `+what+`.</p>`+
		`<form method="post"><button>Connect</button></form><p class="muted">This code connects one device. `+
		`Opened in a scanner or a messaging app? Open it in your browser first: the app may forget it.</p>`)
}

// postInvite connects the device and uses the code up.
func (s *Server) postInvite(w http.ResponseWriter, r *http.Request) {
	if s.invited(w, r) {
		return
	}
	cookie := newDeviceToken() // for a script, which has not opened the page
	if ck, err := r.Cookie(inviteCookieName(r)); err == nil && deviceToken.MatchString(ck.Value) {
		cookie = ck.Value
	}
	g, device, dropped, ok, err := s.acc.useInvite(r.PathValue("token"), cookie, browserName(r), time.Now())
	switch {
	case err != nil:
		httpError(w, http.StatusInternalServerError, err)
		return
	case !ok:
		usedInvite(w)
		return
	}
	s.dropped(g.ID, dropped)
	if err := s.leaveDevice(callerFrom(r)); err != nil { // it was somebody else's
		s.log.Warn("access file", "err", err)
	}
	s.hub.connected(g.ID, device, clientIP(r))
	s.log.Info("device connected", "access", g.Name, "device", browserName(r))
	setAccessCookie(w, r, cookie)
	openPage(w, r, g.Role)
}

func usedInvite(w http.ResponseWriter) {
	invitePage(w, http.StatusForbidden, `<h1>This code does not work any more</h1>`+
		`<p>A code connects one device, within 15 minutes. Ask the engineer for a new one.</p>`+
		`<p class="muted">If this phone was connected in a scanner or a messaging app, that app may have forgotten it: `+
		`scan the new code with the camera, or open it in your browser.</p>`)
}

func invitePage(w http.ResponseWriter, status int, body string) {
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	// The address is the code: no other site gets it. Not "no-referrer", with
	// which the browser sends the form with "Origin: null", refused as coming
	// from another site.
	w.Header().Set("Referrer-Policy", "same-origin")
	w.WriteHeader(status)
	fmt.Fprint(w, `<!doctype html><html lang="en"><meta name="viewport" content="width=device-width"><title>tabula</title><style>`+
		`body{font:18px system-ui;background:#0d0f14;color:#e8eaf0;margin:0;padding:15vh 24px;text-align:center}`+
		`h1{font-size:28px;overflow-wrap:anywhere}.muted{color:#9aa1b0;font-size:15px}`+
		`button{font:600 22px system-ui;padding:18px 48px;margin:16px 0;border:0;border-radius:12px;background:#f0b13c;color:#111}`+
		`input{font:600 32px ui-monospace,monospace;letter-spacing:4px;width:9.5em;max-width:100%;box-sizing:border-box;padding:12px;`+
		`text-align:center;border:2px solid #4a5060;border-radius:10px;background:#171a22;color:inherit}.error{color:#ff8a80}`+
		`button.other{background:#2a2e39;color:inherit;font-size:17px;padding:12px 24px}`+
		`</style><body>`+body)
}

// leaveDevice removes the device a caller was: it signs out, or in as
// somebody else.
func (s *Server) leaveDevice(c caller) error {
	if c.Grant == nil || c.Device == "" {
		return nil
	}
	_, _, err := s.acc.removeDevices(c.Grant.ID, func(d Device) bool { return d.ID == c.Device }, false)
	if err == nil {
		s.hub.kickDevices(c.Grant.ID, []string{c.Device})
	}
	return err
}

// deleteDevice disconnects one device of a person.
func (s *Server) deleteDevice(w http.ResponseWriter, r *http.Request) {
	device := r.PathValue("device")
	d := s.acc.snapshot()
	i := slices.IndexFunc(d.Grants, func(g Grant) bool { return g.ID == r.PathValue("id") })
	if i < 0 || !slices.ContainsFunc(d.Grants[i].Devices, func(d Device) bool { return d.ID == device }) {
		httpError(w, http.StatusNotFound, errors.New("no such device"))
		return
	}
	s.endDevices(w, r, func(d Device) bool { return d.ID == device })
}

// deleteDevices disconnects every device of a person but the caller's own.
func (s *Server) deleteDevices(w http.ResponseWriter, r *http.Request) {
	own := callerFrom(r).Device
	s.endDevices(w, r, func(d Device) bool { return d.ID != own })
}

// endDevices ends the devices match says of the person in the path, their
// open pages included, and the code waiting for a device, if any.
func (s *Server) endDevices(w http.ResponseWriter, r *http.Request, match func(Device) bool) {
	id := r.PathValue("id")
	removed, found, err := s.acc.removeDevices(id, match, true)
	switch {
	case err != nil:
		httpError(w, http.StatusInternalServerError, err)
		return
	case !found:
		httpError(w, http.StatusNotFound, errors.New("no such person"))
		return
	}
	s.hub.kickDevices(id, removed)
	s.log.Info("devices disconnected", "id", id, "devices", len(removed))
	w.WriteHeader(http.StatusNoContent)
}

// deleteOldLink stops accepting the secret of the link an older tabula made
// for a person: the phones that hold it and are not devices yet go.
func (s *Server) deleteOldLink(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	_, found, err := s.acc.removeDevices(id, func(Device) bool { return false }, true)
	switch {
	case err != nil:
		httpError(w, http.StatusInternalServerError, err)
		return
	case !found:
		httpError(w, http.StatusNotFound, errors.New("no such person"))
		return
	}
	s.hub.kickDevices(id, nil)
	s.log.Info("old link ended", "id", id)
	w.WriteHeader(http.StatusNoContent)
}

// typePage is where a device that cannot scan types the digits of a code.
func typePage(w http.ResponseWriter, status int, problem string) {
	if problem != "" {
		problem = `<p class="error" role="alert">` + html.EscapeString(problem) + `</p>`
	}
	invitePage(w, status, `<h1>Connect this device</h1><p>Type the 8 digits shown next to the QR code.</p>`+problem+
		`<form method="post" action="/c"><input name="digits" inputmode="numeric" autocomplete="off" maxlength="16" `+
		`placeholder="0000 0000" aria-label="Code, 8 digits" autofocus required><br><button>Continue</button></form>`)
}

func (s *Server) getDigits(w http.ResponseWriter, r *http.Request) { typePage(w, http.StatusOK, "") }

// postDigits opens the page of the code with the digits typed; nothing is
// used up before its Connect button. Digits are easier to guess than a
// link: wrong ones are limited like passwords, but counted apart.
func (s *Server) postDigits(w http.ResponseWriter, r *http.Request) {
	r.Body = http.MaxBytesReader(w, r.Body, 1<<12)
	digits := strings.Map(func(c rune) rune {
		if c == ' ' || c == '-' {
			return -1
		}
		return c
	}, r.PostFormValue("digits"))
	if len(digits) != inviteDigits || strings.Trim(digits, "0123456789") != "" {
		typePage(w, http.StatusBadRequest, "The code has 8 digits.") // a slip, not a guess
		return
	}
	token, wait := s.tryDigits(clientIP(r), digits, time.Now())
	switch {
	case wait > 0:
		secs := int(math.Ceil(wait.Seconds()))
		w.Header().Set("Retry-After", strconv.Itoa(secs))
		typePage(w, http.StatusTooManyRequests, "Too many wrong codes: try again in "+waitText(secs)+".")
	case token == "":
		s.log.Warn("wrong connection code", "from", clientIP(r))
		typePage(w, http.StatusForbidden, "This code is wrong, used or too old. The engineer's page shows the right one.")
	default:
		http.Redirect(w, r, "/a/"+token, http.StatusSeeOther)
	}
}

// tryDigits checks digits against the limiter, one try at a time. It returns
// the wait when the client must not try yet.
func (s *Server) tryDigits(ip, digits string, now time.Time) (token string, wait time.Duration) {
	s.digitsMu.Lock()
	defer s.digitsMu.Unlock()
	// false, this machine included: the limit for all together is what protects
	// 8 digits, and behind a proxy on this machine every device looks local
	if d := s.digitsLimiter.wait(ip, false, now); d > 0 {
		return "", d
	}
	token, ok := s.acc.tokenOf(digits, now)
	if !ok {
		s.digitsLimiter.failed(ip, false, now)
		return "", 0
	}
	s.digitsLimiter.succeeded(ip)
	return token, 0
}
