package webapi

import (
	"crypto/sha256"
	"crypto/subtle"
	"encoding/base64"
	"encoding/hex"
	"errors"
	"fmt"
	"html"
	"net/http"
	"slices"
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
	Expires time.Time `json:"expires"`
}

// inviteFor is how long a code waits for its device.
const inviteFor = 24 * time.Hour

func newInvite(now time.Time) *Invite {
	return &Invite{Token: randomString(18, base64.RawURLEncoding.EncodeToString), Expires: now.Add(inviteFor).UTC().Truncate(time.Second)}
}

func (v *Invite) valid(now time.Time) bool { return v != nil && now.Before(v.Expires) }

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

func newDeviceToken() string { return randomString(24, base64.RawURLEncoding.EncodeToString) }

// invite returns the code waiting for a device of the person id, a new one
// if there is none or it is too old.
func (a *access) invite(id string, now time.Time) (Invite, bool, error) {
	a.mu.Lock()
	defer a.mu.Unlock()
	g := a.grantLocked(id)
	if g == nil || g.Session {
		return Invite{}, false, nil
	}
	if g.Invite.valid(now) {
		return *g.Invite, true, nil
	}
	g.Invite = newInvite(now)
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

// useInvite uses a code up: the browser holding cookie becomes a device of
// the person it is for. ok is false when the code is used or too old.
func (a *access) useInvite(token, cookie, name string, now time.Time) (g Grant, dropped string, ok bool, err error) {
	a.mu.Lock()
	defer a.mu.Unlock()
	p := a.inviteLocked(token, now)
	if p == nil {
		return Grant{}, "", false, nil
	}
	p.Invite = nil
	dropped = p.addDevice(cookie, name, now)
	return Grant{ID: p.ID, Name: p.Name, Role: p.Role, Bus: p.Bus}, dropped, true, a.saveLocked()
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
// revoke, the code waiting for a device goes too, so that none of them comes
// back with it. It returns the devices removed.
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
	}
	if len(kept) == 0 {
		g.Token = "" // of the phones connected with an older tabula, if any is left
	}
	return removed, true, a.saveLocked()
}

// used notes that a caller's device or session was used now.
func (a *access) used(c caller, now time.Time) error {
	if c.Grant == nil || c.Device == "" && !c.Grant.Session {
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
	setAccessCookie(w, cookie)
	r.Header.Del("Cookie")
	r.AddCookie(&http.Cookie{Name: accessCookie, Value: cookie})
}

// adoptDevice gives a cookie of its own to a browser holding the secret of
// a link, as an older tabula set it: it stays connected.
func (s *Server) adoptDevice(w http.ResponseWriter, r *http.Request) {
	c := s.callerOf(r)
	if c.Grant == nil || c.Grant.Session || c.Device != "" || !strings.HasPrefix(r.UserAgent(), "Mozilla/") {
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
		writeJSON(w, http.StatusOK, v)
	}
}

// inviteCookie holds, on the page of a code only, the cookie the browser
// gets once connected: if the answer is lost on the way (a second tap, a bad
// Wi-Fi), trying again finds the device made the first time.
const inviteCookie = "tabula_invite"

// invited answers a browser that is connected already: with this very code,
// or as a device of the person the code is for.
func (s *Server) invited(w http.ResponseWriter, r *http.Request) bool {
	if ck, err := r.Cookie(inviteCookie); err == nil {
		if g, device, ok := s.acc.byCookie(ck.Value); ok && device != "" {
			setAccessCookie(w, ck.Value)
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
	w.Header().Set("Cache-Control", "no-store")
	if s.invited(w, r) {
		return
	}
	g, ok := s.acc.byInvite(r.PathValue("token"), time.Now())
	if !ok {
		usedInvite(w)
		return
	}
	if ck, err := r.Cookie(inviteCookie); err != nil || len(ck.Value) < 32 {
		http.SetCookie(w, &http.Cookie{Name: inviteCookie, Value: newDeviceToken(), Path: r.URL.Path, MaxAge: 3600,
			HttpOnly: true, SameSite: http.SameSiteStrictMode})
	}
	what := map[Role]string{RoleMusician: "their in-ear mix", RoleViewer: "to watch the console", RoleEngineer: "full control of the console"}[g.Role]
	invitePage(w, http.StatusOK, `<h1>`+html.EscapeString(g.Name)+`</h1><p>Connect this device: `+what+`.</p>`+
		`<form method="post"><button>Connect</button></form><p class="muted">This code connects one device.</p>`)
}

// postInvite connects the device and uses the code up.
func (s *Server) postInvite(w http.ResponseWriter, r *http.Request) {
	if s.invited(w, r) {
		return
	}
	cookie := newDeviceToken() // for a script, which has not opened the page
	if ck, err := r.Cookie(inviteCookie); err == nil && len(ck.Value) >= 32 {
		cookie = ck.Value
	}
	g, dropped, ok, err := s.acc.useInvite(r.PathValue("token"), cookie, browserName(r), time.Now())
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
	s.log.Info("device connected", "access", g.Name, "device", browserName(r))
	setAccessCookie(w, cookie)
	openPage(w, r, g.Role)
}

func usedInvite(w http.ResponseWriter) {
	invitePage(w, http.StatusForbidden, `<h1>This code does not work any more</h1>`+
		`<p>A code connects one device, within a day. Ask the engineer for a new one.</p>`)
}

func invitePage(w http.ResponseWriter, status int, body string) {
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.WriteHeader(status)
	fmt.Fprint(w, `<!doctype html><html lang="en"><meta name="viewport" content="width=device-width"><title>tabula</title><style>`+
		`body{font:18px system-ui;background:#0d0f14;color:#e8eaf0;margin:0;padding:15vh 24px;text-align:center}`+
		`h1{font-size:28px;overflow-wrap:anywhere}.muted{color:#9aa1b0;font-size:15px}`+
		`button{font:600 22px system-ui;padding:18px 48px;margin:16px 0;border:0;border-radius:12px;background:#f0b13c;color:#111}`+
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
