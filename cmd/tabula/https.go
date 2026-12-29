package main

import (
	"crypto/tls"
	"log/slog"
	"net"
	"time"

	"github.com/yoda-jm/tabula/pkg/webapi"
)

const httpsPort = "8443" // of -https auto

// httpsServer is what serving HTTPS takes.
type httpsServer struct {
	ln   net.Listener
	cert tls.Certificate
}

// listenHTTPS listens for HTTPS as the -https flag says, nil without it.
// http is where plain HTTP listens, httpFlag what -http asked for. When it
// was not asked for (auto), failing is no reason not to start: a show runs
// without it.
func listenHTTPS(log *slog.Logger, flag string, http net.Addr, httpFlag, certFile string) (*httpsServer, error) {
	addr := flag
	switch flag {
	case "none", "":
		return nil, nil
	case "auto":
		if a, ok := http.(*net.TCPAddr); !ok || a.IP.IsLoopback() {
			return nil, nil // this machine only: nothing goes over the network
		}
		host, _, _ := net.SplitHostPort(httpFlag)
		addr = net.JoinHostPort(host, httpsPort)
	}
	sec, err := openHTTPS(log, addr, certFile)
	if err != nil && flag == "auto" {
		log.Warn("no HTTPS: plain HTTP only", "err", err)
		return nil, nil
	}
	return sec, err
}

func openHTTPS(log *slog.Logger, addr, certFile string) (*httpsServer, error) {
	cert, made, err := webapi.LoadCertificate(certFile, time.Now())
	if err != nil {
		return nil, err
	}
	if made {
		log.Info("HTTPS certificate made: browsers warn about it once", "file", certFile)
	}
	if cert.Leaf.NotAfter.Before(time.Now()) { // one put there by somebody
		log.Warn("the HTTPS certificate has expired", "file", certFile, "on", cert.Leaf.NotAfter)
	}
	ln, err := webapi.Listen(addr)
	if err != nil {
		return nil, err
	}
	return &httpsServer{ln: ln, cert: cert}, nil
}
