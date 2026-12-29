package emu

import (
	"net"
	"testing"

	"github.com/yoda-jm/tabula/pkg/osc"
)

// Any packet a remote app sends leaves the emulator running.
func FuzzHandle(f *testing.F) {
	for _, m := range []osc.Message{
		osc.NewMessage("/info"),
		osc.NewMessage("/xremote"),
		osc.NewMessage("/node", osc.String("ch/01/config")),
		osc.NewMessage("/", osc.String("/ch/01/mix/fader 3")),
		osc.NewMessage("/ch/01/mix/fader", osc.Float(0.5)),
		osc.NewMessage("/subscribe", osc.String("/ch/01/mix/fader"), osc.Int(10)),
		osc.NewMessage("/batchsubscribe", osc.String("/b"), osc.String("/meters/1"), osc.Int(0), osc.Int(0), osc.Int(10)),
		osc.NewMessage("/formatsubscribe", osc.String("/fs"), osc.String("/ch/**/mix/on"), osc.Int(1), osc.Int(8), osc.Int(10)),
		osc.NewMessage("/meters", osc.String("/meters/1"), osc.Int(0), osc.Int(0), osc.Int(10)),
		osc.NewMessage("/copy", osc.String("libchan"), osc.Int(0), osc.Int(1)),
		osc.NewMessage("/save", osc.String("scene"), osc.Int(1), osc.String("a"), osc.String("b")),
		osc.NewMessage("/load", osc.String("scene"), osc.Int(1)),
		osc.NewMessage("/-action/goscene", osc.Int(1)),
	} {
		f.Add(m.Bytes())
	}
	conn, err := net.ListenUDP("udp", &net.UDPAddr{IP: net.IPv4(127, 0, 0, 1)}) // answers go to itself, never read
	if err != nil {
		f.Fatal(err)
	}
	f.Cleanup(func() { conn.Close() })
	s := offline()
	s.conn.Store(conn)
	from := conn.LocalAddr().(*net.UDPAddr)
	f.Fuzz(func(t *testing.T, pkt []byte) {
		s.handle(pkt, from)
	})
}
