package web

import (
	"compress/gzip"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"testing/fstest"
)

var build = fstest.MapFS{
	"index.html":         {Data: []byte("<!doctype html><title>tabula</title>")},
	"favicon.svg":        {Data: []byte("<svg/>")},
	"assets/index-A1.js": {Data: []byte("console.log('" + strings.Repeat("tabula ", 500) + "')")},
}

func get(h http.Handler, method, path, encoding string) *http.Response {
	r := httptest.NewRequest(method, path, nil)
	r.Header.Set("Accept-Encoding", encoding)
	w := httptest.NewRecorder()
	h.ServeHTTP(w, r)
	return w.Result()
}

func body(t *testing.T, res *http.Response) string {
	t.Helper()
	var from io.Reader = res.Body
	if res.Header.Get("Content-Encoding") == "gzip" {
		gz, err := gzip.NewReader(res.Body)
		if err != nil {
			t.Fatal(err)
		}
		from = gz
	}
	data, err := io.ReadAll(from)
	if err != nil {
		t.Fatal(err)
	}
	return string(data)
}

func TestServe(t *testing.T) {
	const kept, asked = "public, max-age=31536000, immutable", "no-cache"
	for _, c := range []struct {
		path, file, ctype, cache string
	}{
		{"/", "index.html", "text/html; charset=utf-8", asked},
		{"/c", "index.html", "text/html; charset=utf-8", asked}, // a client-side route
		{"/favicon.svg", "favicon.svg", "image/svg+xml", asked},
		{"/assets/index-A1.js", "assets/index-A1.js", "text/javascript; charset=utf-8", kept},
	} {
		for _, fixed := range []bool{true, false} {
			for _, enc := range []string{"gzip, br", ""} {
				res := get(serve(build, fixed), "GET", c.path, enc)
				if res.StatusCode != 200 || body(t, res) != string(build[c.file].Data) {
					t.Errorf("%s (fixed %v, %q): status %d, or not %s", c.path, fixed, enc, res.StatusCode, c.file)
				}
				if got := res.Header.Get("Cache-Control"); got != c.cache {
					t.Errorf("%s: Cache-Control %q, want %q", c.path, got, c.cache)
				}
				if got := res.Header.Get("Content-Encoding") == "gzip"; got != (fixed && enc != "") {
					t.Errorf("%s (fixed %v, %q): compressed %v", c.path, fixed, enc, got)
				}
				if got := res.Header.Get("Content-Type"); fixed && enc != "" && got != c.ctype {
					t.Errorf("%s: Content-Type %q, want %q", c.path, got, c.ctype)
				}
			}
		}
	}
}

// A page opened before an update asks for files of the old build: not
// found, rather than index.html taken for a script, and kept as one.
func TestServeOldAsset(t *testing.T) {
	res := get(serve(build, true), "GET", "/assets/index-OLD.js", "gzip")
	if res.StatusCode != 404 || res.Header.Get("Cache-Control") != "no-store" {
		t.Errorf("status %d, Cache-Control %q; want 404, no-store", res.StatusCode, res.Header.Get("Cache-Control"))
	}
}

func TestServeHead(t *testing.T) {
	res := get(serve(build, true), "HEAD", "/assets/index-A1.js", "gzip")
	raw, _ := io.ReadAll(res.Body)
	if res.StatusCode != 200 || len(raw) != 0 || res.Header.Get("Content-Length") == "" {
		t.Errorf("HEAD: status %d, length %q", res.StatusCode, res.Header.Get("Content-Length"))
	}
}
