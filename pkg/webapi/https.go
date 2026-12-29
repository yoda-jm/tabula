package webapi

import (
	"bytes"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/tls"
	"crypto/x509"
	"crypto/x509/pkix"
	"encoding/pem"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"math/big"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"time"
)

// HTTPS, next to plain HTTP, with a certificate tabula makes itself: nothing
// to install and no Internet needed. No browser knows such a certificate, so
// each warns the first time; the engineer's devices go through that once,
// and what they send (the password, their cookie) cannot be read on the
// Wi-Fi. It does not prove that the machine answering is tabula: that takes
// a certificate browsers trust, which may be put in the same file.

const (
	// certFor is how long our certificate lasts: iOS and macOS refuse one
	// valid for more than 825 days (https://support.apple.com/103769).
	certFor = 820 * 24 * time.Hour
	// certRenew is the time left below which a start makes a new one. Not
	// sooner than needed: browsers warn again about a new certificate.
	certRenew = 30 * 24 * time.Hour
	// certOrg marks the certificates made here, the only ones replaced.
	certOrg = "tabula, made on this machine"
)

// LoadCertificate reads the certificate and its key from the PEM file path.
// It makes them when there is no file, or when the one it made is about to
// expire; made tells so. A certificate put there by somebody is only read.
// The certificate is not tied to the IP address, which changes with the
// venue: a new one would make the browsers warn again.
func LoadCertificate(path string, now time.Time) (cert tls.Certificate, made bool, err error) {
	data, err := os.ReadFile(path)
	switch {
	case errors.Is(err, fs.ErrNotExist):
	case err != nil:
		return tls.Certificate{}, false, err
	default:
		cert, err = tls.X509KeyPair(data, data)
		if err != nil {
			return tls.Certificate{}, false, fmt.Errorf("%s: %w", path, err)
		}
		org := cert.Leaf.Subject.Organization
		ours := len(org) == 1 && org[0] == certOrg
		if !ours || cert.Leaf.NotAfter.Sub(now) > certRenew {
			return cert, false, nil
		}
	}
	if data, err = makeCertificate(now); err != nil {
		return tls.Certificate{}, false, err
	}
	if err = os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		return tls.Certificate{}, false, err
	}
	tmp := path + ".tmp"
	if err = os.WriteFile(tmp, data, 0o600); err != nil { // it holds the key
		return tls.Certificate{}, false, err
	}
	if err = os.Rename(tmp, path); err != nil {
		return tls.Certificate{}, false, err
	}
	cert, err = tls.X509KeyPair(data, data)
	return cert, true, err
}

// makeCertificate makes a self-signed certificate and its key, in PEM.
func makeCertificate(now time.Time) ([]byte, error) {
	key, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	if err != nil {
		return nil, err
	}
	serial, err := rand.Int(rand.Reader, new(big.Int).Lsh(big.NewInt(1), 127))
	if err != nil {
		return nil, err
	}
	names := []string{"localhost"}
	if host, err := os.Hostname(); err == nil {
		if host, _, _ = strings.Cut(strings.ToLower(host), "."); host != "" && host != "localhost" {
			names = append(names, host, host+".local")
		}
	}
	start := now.Add(-24 * time.Hour) // a tablet's clock may be a little behind
	tmpl := &x509.Certificate{
		SerialNumber:          serial,
		Subject:               pkix.Name{CommonName: "tabula", Organization: []string{certOrg}},
		NotBefore:             start,
		NotAfter:              start.Add(certFor),
		KeyUsage:              x509.KeyUsageDigitalSignature,
		ExtKeyUsage:           []x509.ExtKeyUsage{x509.ExtKeyUsageServerAuth},
		BasicConstraintsValid: true, // and no CA: it vouches for nothing else
		DNSNames:              names,
		IPAddresses:           []net.IP{net.IPv4(127, 0, 0, 1)},
	}
	der, err := x509.CreateCertificate(rand.Reader, tmpl, tmpl, &key.PublicKey, key)
	if err != nil {
		return nil, err
	}
	keyDER, err := x509.MarshalPKCS8PrivateKey(key)
	if err != nil {
		return nil, err
	}
	var b bytes.Buffer
	pem.Encode(&b, &pem.Block{Type: "CERTIFICATE", Bytes: der})
	pem.Encode(&b, &pem.Block{Type: "PRIVATE KEY", Bytes: keyDER})
	return b.Bytes(), nil
}

// SetHTTPSPort tells the server the port it also serves HTTPS on (0: none),
// for the addresses of the engineers' codes and of the sign-in page.
func (s *Server) SetHTTPSPort(port int) {
	s.mu.Lock()
	s.httpsPort = port
	s.mu.Unlock()
}

func (s *Server) getHTTPSPort() int {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.httpsPort
}

// Cookies are shared by all the ports of a host. One given over HTTPS is
// marked Secure, so that the browser never sends it over plain HTTP, and has
// a name of its own: a browser refuses to replace a Secure cookie over HTTP,
// and would then not connect there. "__Host-" makes it refuse one of that
// name set over HTTP.

func accessCookieName(r *http.Request) string {
	if r.TLS != nil {
		return "__Host-" + accessCookie
	}
	return accessCookie
}

func inviteCookieName(r *http.Request) string {
	if r.TLS != nil {
		return "__Secure-" + inviteCookie
	}
	return inviteCookie
}

// QuietTLS is the log of an HTTP server without its lines about failed TLS
// handshakes: a browser that shows its warning about our certificate ends
// the connection, each time.
func QuietTLS(w io.Writer) io.Writer { return quietTLS{w} }

type quietTLS struct{ w io.Writer }

func (q quietTLS) Write(b []byte) (int, error) {
	if bytes.Contains(b, []byte("TLS handshake error")) {
		return len(b), nil
	}
	return q.w.Write(b)
}
