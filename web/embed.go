// Package web embeds the GUI built with Vite (npm run build in this
// directory) into the tabula binary.
package web

import (
	"bytes"
	"compress/gzip"
	"embed"
	"io/fs"
	"net/http"
	"os"
	"path"
	"strconv"
	"strings"
	"sync"
)

//go:embed all:dist
var dist embed.FS

// Handler serves the GUI from dir if set, else the embedded build. Unknown
// paths get index.html, so client-side routes work on reload; not those under
// assets/: a file of an older build, asked for by a page opened before tabula
// was updated, is not found.
//
// The files of assets/ carry a hash of what they hold in their name: browsers
// keep them. index.html, which names them, is asked for each time. The
// embedded files are sent compressed.
func Handler(dir string) http.Handler {
	var files fs.FS
	if dir != "" {
		files = os.DirFS(dir)
	} else {
		files, _ = fs.Sub(dist, "dist")
	}
	return serve(files, dir == "")
}

// serve serves the GUI in files, compressed if they never change.
func serve(files fs.FS, fixed bool) http.Handler {
	if _, err := fs.Stat(files, "index.html"); err != nil {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			w.Header().Set("Content-Type", "text/html; charset=utf-8")
			w.Write([]byte(notBuilt))
		})
	}
	server := http.FileServerFS(files)
	packed := &gzipped{files: files}
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		name := strings.TrimPrefix(path.Clean(r.URL.Path), "/")
		if name != "" {
			if _, err := fs.Stat(files, name); err != nil {
				if strings.HasPrefix(name, "assets/") {
					w.Header().Set("Cache-Control", "no-store")
					http.NotFound(w, r)
					return
				}
				name, r.URL.Path = "", "/"
			}
		}
		if strings.HasPrefix(name, "assets/") {
			w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
		} else {
			w.Header().Set("Cache-Control", "no-cache")
		}
		if name == "" {
			name = "index.html"
		}
		// a directory given with -web-dir may change: it is served as it is
		if fixed && packed.serve(w, r, name) {
			return
		}
		server.ServeHTTP(w, r)
	})
}

// gzipped keeps the text files compressed, each from its first request on.
type gzipped struct {
	files fs.FS
	mu    sync.Mutex
	done  map[string][]byte
}

// serve sends the file compressed; false when it, or the browser, is not for that.
func (g *gzipped) serve(w http.ResponseWriter, r *http.Request, name string) bool {
	switch path.Ext(name) {
	case ".js", ".css", ".html", ".svg":
	default:
		return false
	}
	w.Header().Add("Vary", "Accept-Encoding")
	if (r.Method != http.MethodGet && r.Method != http.MethodHead) || !strings.Contains(r.Header.Get("Accept-Encoding"), "gzip") {
		return false
	}
	data, err := g.get(name)
	if err != nil {
		return false
	}
	w.Header().Set("Content-Type", contentType(name))
	w.Header().Set("Content-Encoding", "gzip")
	w.Header().Set("Content-Length", strconv.Itoa(len(data)))
	if r.Method == http.MethodGet {
		w.Write(data)
	}
	return true
}

func (g *gzipped) get(name string) ([]byte, error) {
	g.mu.Lock()
	defer g.mu.Unlock()
	if data, ok := g.done[name]; ok {
		return data, nil
	}
	raw, err := fs.ReadFile(g.files, name)
	if err != nil {
		return nil, err
	}
	var buf bytes.Buffer
	gz, _ := gzip.NewWriterLevel(&buf, gzip.BestCompression)
	if _, err := gz.Write(raw); err != nil {
		return nil, err
	}
	if err := gz.Close(); err != nil {
		return nil, err
	}
	if g.done == nil {
		g.done = map[string][]byte{}
	}
	g.done[name] = buf.Bytes()
	return g.done[name], nil
}

// contentType does not ask the system (mime.TypeByExtension): a Windows
// registry may call .js text/plain, which browsers refuse for a module.
func contentType(name string) string {
	switch path.Ext(name) {
	case ".js":
		return "text/javascript; charset=utf-8"
	case ".css":
		return "text/css; charset=utf-8"
	case ".svg":
		return "image/svg+xml"
	}
	return "text/html; charset=utf-8"
}

const notBuilt = `<!doctype html><meta charset="utf-8"><title>tabula</title>
<body style="font:15px system-ui;margin:2rem;max-width:40rem">
<h1>tabula</h1><p>The GUI was not built into this binary.</p>
<pre>cd web && npm ci && npm run build && cd .. && go build ./cmd/tabula</pre>
<p>The API is available under <a href="/api/status">/api/</a>.</p></body>`
