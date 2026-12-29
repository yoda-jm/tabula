package webapi

import (
	"crypto/sha256"
	"crypto/subtle"
	"encoding/base64"
	"encoding/hex"
	"errors"
	"net/http"
	"slices"
	"strings"
	"time"
)

// The devices of an access link. A person may open their link on a phone and
// a tablet: each gets a cookie of its own, so the engineer sees them apart
// on the Access page and disconnects one without the others. The link itself
// stays open to whoever holds it (its QR code can be scanned again), unless
// it is replaced on the way.

// Device is a browser that opened an access link.
type Device struct {
	ID      string    `json:"id"`
	Name    string    `json:"name"`           // the browser and its system, never its address
	Hash    string    `json:"hash,omitempty"` // of its cookie; stays in the access file
	Created time.Time `json:"created"`
	Seen    time.Time `json:"seen"` // last use, right to within seenEvery
}

const (
	// seenEvery limits how often using an access writes the access file.
	seenEvery = time.Hour
	// maxDevices is how many devices a link keeps: beyond, the one unused
	// for the longest goes (a browser that forgets its cookies is a new
	// device each time it opens the link).
	maxDevices = 50
)

func hashToken(token string) string {
	sum := sha256.Sum256([]byte(token))
	return hex.EncodeToString(sum[:])
}

func newLinkToken() string { return randomString(18, base64.RawURLEncoding.EncodeToString) }

// byCookie finds the access a cookie gives, and the device it was made for:
// "" for a session, or for a cookie holding the link's own token (made by a
// tabula older than the devices, or by a script).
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

// addDevice adds a device to the link id. It returns the device's cookie and
// the device that had to go to make room, if any.
func (a *access) addDevice(id, name string, now time.Time) (token, dropped string, err error) {
	a.mu.Lock()
	defer a.mu.Unlock()
	g := a.grantLocked(id)
	if g == nil {
		return "", "", errors.New("no such access")
	}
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
	token = randomString(24, base64.RawURLEncoding.EncodeToString)
	now = now.UTC().Truncate(time.Second)
	g.Devices = append(g.Devices, Device{
		ID: randomString(6, hex.EncodeToString), Name: name, Hash: hashToken(token), Created: now, Seen: now,
	})
	return token, dropped, a.saveLocked()
}

// removeDevices removes the devices of the link id that match says, and
// replaces the link when newLink. It returns the devices removed.
func (a *access) removeDevices(id string, match func(Device) bool, newLink bool) (removed []string, found bool, err error) {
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
	if len(removed) == 0 && !newLink {
		return nil, true, nil
	}
	g.Devices = kept
	if newLink {
		g.Token = newLinkToken()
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

// connectDevice makes the request's browser a device of the link g and
// hands it its cookie; r then reads as signed in with it.
func (s *Server) connectDevice(w http.ResponseWriter, r *http.Request, g Grant) error {
	name := browserName(r)
	token, dropped, err := s.acc.addDevice(g.ID, name, time.Now())
	if err != nil {
		return err
	}
	if dropped != "" {
		s.hub.kickDevices(g.ID, []string{dropped})
	}
	setAccessCookie(w, token)
	r.Header.Del("Cookie")
	r.AddCookie(&http.Cookie{Name: accessCookie, Value: token})
	s.log.Info("device connected", "access", g.Name, "device", name)
	return nil
}

// adoptDevice gives a cookie of its own to a browser still holding the
// link's token, as tabula set it before it told devices apart. Scripts that
// send the link's token go on with it.
func (s *Server) adoptDevice(w http.ResponseWriter, r *http.Request) {
	c := s.callerOf(r)
	if c.Grant == nil || c.Grant.Session || c.Device != "" || !strings.HasPrefix(r.UserAgent(), "Mozilla/") {
		return
	}
	if err := s.connectDevice(w, r, *c.Grant); err != nil {
		s.log.Warn("access file", "err", err)
	}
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

// deleteDevice disconnects one device of a link.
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

// deleteDevices disconnects every device of a link but the caller's own.
func (s *Server) deleteDevices(w http.ResponseWriter, r *http.Request) {
	own := callerFrom(r).Device
	s.endDevices(w, r, func(d Device) bool { return d.ID != own })
}

// endDevices ends the devices match says of the link in the path, their open
// pages included; ?new_link=true replaces the link too, so that it cannot be
// opened again with the old one.
func (s *Server) endDevices(w http.ResponseWriter, r *http.Request, match func(Device) bool) {
	id, newLink := r.PathValue("id"), r.URL.Query().Get("new_link") == "true"
	removed, found, err := s.acc.removeDevices(id, match, newLink)
	switch {
	case err != nil:
		httpError(w, http.StatusInternalServerError, err)
		return
	case !found:
		httpError(w, http.StatusNotFound, errors.New("no such access link"))
		return
	}
	s.hub.kickDevices(id, removed)
	s.log.Info("devices disconnected", "id", id, "devices", len(removed), "new link", newLink)
	w.WriteHeader(http.StatusNoContent)
}
