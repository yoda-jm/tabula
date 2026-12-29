package webapi

import (
	"bytes"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/tls"
	"crypto/x509"
	"crypto/x509/pkix"
	"encoding/json"
	"encoding/pem"
	"math/big"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"testing"
	"time"
)

func TestLoadCertificate(t *testing.T) {
	path := filepath.Join(t.TempDir(), "new", "https.pem")
	now := time.Now()
	first, made, err := LoadCertificate(path, now)
	if err != nil || !made {
		t.Fatalf("first start: made %v, %v", made, err)
	}
	leaf := first.Leaf
	if d := leaf.NotAfter.Sub(leaf.NotBefore); d > 825*24*time.Hour {
		t.Errorf("valid for %v: iOS refuses more than 825 days", d)
	}
	if leaf.IsCA || len(leaf.ExtKeyUsage) != 1 || leaf.VerifyHostname("localhost") != nil {
		t.Errorf("certificate: CA %v, usage %v, names %v", leaf.IsCA, leaf.ExtKeyUsage, leaf.DNSNames)
	}
	if fi, err := os.Stat(path); err != nil || runtime.GOOS != "windows" && fi.Mode().Perm() != 0o600 {
		t.Errorf("the key's file: %v %v", fi.Mode(), err)
	}

	// the same one as long as it can be: a new one makes the browsers warn again
	again, made, err := LoadCertificate(path, leaf.NotAfter.Add(-certRenew-time.Hour))
	if err != nil || made || !bytes.Equal(again.Certificate[0], first.Certificate[0]) {
		t.Errorf("next start: made %v, %v", made, err)
	}
	late := leaf.NotAfter.Add(-certRenew + time.Hour)
	renewed, made, err := LoadCertificate(path, late)
	if err != nil || !made || !renewed.Leaf.NotAfter.After(leaf.NotAfter) {
		t.Errorf("about to expire: made %v, %v", made, err)
	}

	// somebody's own is never replaced, not even expired; nor is what cannot be read
	os.WriteFile(path, ownCertificate(t), 0o600)
	if own, made, err := LoadCertificate(path, now.AddDate(100, 0, 0)); err != nil || made || own.Leaf.Subject.CommonName != "own.example" {
		t.Errorf("somebody's own: made %v, %v", made, err)
	}
	os.WriteFile(path, []byte("not a certificate"), 0o600)
	if _, made, err := LoadCertificate(path, now); err == nil || made || !strings.Contains(err.Error(), path) {
		t.Errorf("no certificate in the file: made %v, %v", made, err)
	}
}

// ownCertificate is a certificate not made by tabula, valid for a day, with its key.
func ownCertificate(t *testing.T) []byte {
	t.Helper()
	key, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	tmpl := &x509.Certificate{SerialNumber: big.NewInt(1), Subject: pkix.Name{CommonName: "own.example"},
		NotBefore: time.Now().Add(-time.Hour), NotAfter: time.Now().Add(24 * time.Hour)}
	der, err := x509.CreateCertificate(rand.Reader, tmpl, tmpl, &key.PublicKey, key)
	if err != nil {
		t.Fatal(err)
	}
	keyDER, _ := x509.MarshalPKCS8PrivateKey(key)
	return append(pem.EncodeToMemory(&pem.Block{Type: "CERTIFICATE", Bytes: der}),
		pem.EncodeToMemory(&pem.Block{Type: "PRIVATE KEY", Bytes: keyDER})...)
}

// overTLS sends a request as over HTTPS, with cookies as "name=value".
func overTLS(h http.Handler, method, path, body string, cookies ...*http.Cookie) *httptest.ResponseRecorder {
	req := httptest.NewRequest(method, path, strings.NewReader(body))
	req.RemoteAddr, req.Host, req.TLS = phone, "192.0.2.1:8443", &tls.ConnectionState{}
	for _, c := range cookies {
		req.AddCookie(c)
	}
	w := httptest.NewRecorder()
	h.ServeHTTP(w, req)
	return w
}

func TestCookiesOverHTTPS(t *testing.T) {
	api, h, _ := linkServer(t)
	api.SetHTTPSPort(8443)
	if w := from(h, here, "POST", "/api/access/password", `{"password":"backstage-2026"}`, ""); w.Code != http.StatusOK {
		t.Fatal(w.Code, w.Body)
	}
	w := overTLS(h, "POST", "/api/login", `{"password":"backstage-2026"}`)
	cookies := w.Result().Cookies()
	if w.Code != http.StatusOK || len(cookies) != 1 {
		t.Fatalf("sign in: %d %s %v", w.Code, w.Body, cookies)
	}
	c := cookies[0]
	if c.Name != "__Host-tabula_access" || !c.Secure || !c.HttpOnly || c.Path != "/" || c.Domain != "" {
		t.Errorf("cookie: %v", c)
	}
	role := func(w *httptest.ResponseRecorder) Role {
		var v whoView
		json.Unmarshal(w.Body.Bytes(), &v)
		if v.HTTPSPort != 8443 {
			t.Errorf("https_port %d", v.HTTPSPort)
		}
		return v.Role
	}
	if r := role(overTLS(h, "GET", "/api/whoami", "", c)); r != RoleEngineer {
		t.Errorf("with its cookie: %s", r)
	}
	// each side reads its own cookie only
	if r := role(overTLS(h, "GET", "/api/whoami", "", &http.Cookie{Name: accessCookie, Value: c.Value})); r != RoleNone {
		t.Errorf("a plain HTTP cookie over HTTPS: %s", r)
	}
	if r := role(from(h, phone, "GET", "/api/whoami", "", "")); r != RoleNone {
		t.Errorf("no cookie: %s", r)
	}
	// signing out forgets it, with the attributes the browser wants
	out := overTLS(h, "POST", "/api/logout", "", c).Result().Cookies()
	if len(out) != 1 || out[0].Name != c.Name || out[0].MaxAge >= 0 || !out[0].Secure {
		t.Errorf("sign out: %v", out)
	}
	// plain HTTP is as before
	w = from(h, phone, "POST", "/api/login", `{"password":"backstage-2026"}`, "")
	if cs := w.Result().Cookies(); len(cs) != 1 || cs[0].Name != accessCookie || cs[0].Secure {
		t.Errorf("sign in over HTTP: %v", cs)
	}
}

func TestCodeOverHTTPS(t *testing.T) {
	api, h, _ := linkServer(t)
	g, err := api.acc.add("Desk", RoleEngineer, 0)
	if err != nil {
		t.Fatal(err)
	}
	page := overTLS(h, "GET", "/a/"+g.Invite.Token, "")
	set := page.Result().Cookies()
	if len(set) != 1 || set[0].Name != "__Secure-tabula_invite" || !set[0].Secure {
		t.Fatalf("the page of a code: %d %v", page.Code, set)
	}
	w := overTLS(h, "POST", "/a/"+g.Invite.Token, "", set[0])
	got := w.Result().Cookies()
	if w.Code != http.StatusSeeOther || len(got) != 1 || got[0].Name != "__Host-tabula_access" || !got[0].Secure || got[0].Value != set[0].Value {
		t.Fatalf("connect: %d %v", w.Code, got)
	}
}

func TestQuietTLS(t *testing.T) {
	var b bytes.Buffer
	w := QuietTLS(&b)
	w.Write([]byte("http: TLS handshake error from 192.0.2.10:5000: remote error: tls: unknown certificate\n"))
	w.Write([]byte("http: panic serving\n"))
	if b.String() != "http: panic serving\n" {
		t.Errorf("log: %q", b.String())
	}
}
