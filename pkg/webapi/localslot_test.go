package webapi

import (
	"net/http"
	"path/filepath"
	"sync"
	"testing"
	"time"
)

// TestLocalSlot: a local replay opened after tabula was asked to go
// elsewhere gives up.
func TestLocalSlot(t *testing.T) {
	var o localSlot
	l := &localState{name: "show"}
	left := o.leaves()
	if o.take() != nil {
		t.Error("none is open")
	}
	if o.put(l, left) || o.now() != nil {
		t.Error("opened after another console was chosen")
	}
	if !o.put(l, o.leaves()) || o.now() != l || o.take() != l || o.now() != nil {
		t.Error("open, then closed")
	}
}

// TestLeavingLocalKeepsItsPlace: until the console is another one, the local
// replay counts as open: a recording would record the session console.
func TestLeavingLocalKeepsItsPlace(t *testing.T) {
	api := New(quiet)
	sessions := t.TempDir()
	api.SetSessionsDir(sessions)
	localSession(t, filepath.Join(sessions, "show"), "/ch/01")
	if code, err := api.OpenLocal("show", 0); err != nil {
		t.Fatal(code, err)
	}
	api.leaveConsole(func(l *localState) {
		if l == nil || api.act.canRecord() == nil {
			t.Error("a recording could start on the session console")
		}
		api.mu.Lock()
		api.closeLocked()
		api.mu.Unlock()
	})
	if err := api.act.canRecord(); err != nil {
		t.Errorf("after it: %v", err)
	}
}

// TestLocalAndConnectTogether: local replays opened and consoles chosen at
// once: tabula ends connected to the console it shows.
func TestLocalAndConnectTogether(t *testing.T) {
	_, emuAddr := startEmu(t)
	api, ts := cueServer(t)
	localSession(t, filepath.Join(api.sessionsDir, "show"), "/ch/01")
	stop := time.Now().Add(1500 * time.Millisecond)
	var wg sync.WaitGroup
	loop := func(calls ...func()) {
		wg.Go(func() {
			for i := 0; time.Now().Before(stop); i++ {
				calls[i%len(calls)]()
			}
		})
	}
	open := func() { api.OpenLocal("show", 0) }
	loop(open, func() { api.CloseLocal(true) })
	loop(open)
	loop(func() { api.Connect(emuAddr) }, func() { request(t, http.MethodPost, ts.URL+"/api/disconnect", ``) })
	loop(func() { api.status() }, func() { api.recordStatus() })
	done := make(chan struct{})
	go func() { wg.Wait(); close(done) }()
	select {
	case <-done:
	case <-time.After(30 * time.Second):
		t.Fatal("stuck")
	}
	if l := api.local.now(); (l != nil) != api.act.reads("show") {
		t.Errorf("open: %v, reserved: %v", l != nil, api.act.reads("show"))
	}
	api.Connect(emuAddr)
	connected(t, ts.URL)
	if st := api.status(); st.Local != nil || st.Console == nil || st.Console.Addr != emuAddr {
		t.Errorf("after choosing the console: %+v", st)
	}
	if code, err := api.OpenLocal("show", 0); err != nil {
		t.Fatal(code, err)
	}
	connected(t, ts.URL)
	if st := api.status(); st.Local == nil || st.Console.Addr != api.local.now().addr {
		t.Errorf("after opening the session: %+v", st)
	}
	api.CloseLocal(true)
	connected(t, ts.URL)
	if st := api.status(); st.Local != nil || st.Console.Addr != emuAddr {
		t.Errorf("back to the console: %+v", st)
	}
}
