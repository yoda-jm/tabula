package audio

import (
	"os"
	"path/filepath"
	"runtime"
	"strings"
)

// program finds a recorder program: next to tabula's own executable first
// (the ffmpeg the macOS and Windows archives hold, or ffmpeg.exe unzipped
// next to tabula.exe), else on the PATH. Without either, it gives name back:
// running it then says it is not found.
func program(name string) string {
	dir := ""
	if exe, err := os.Executable(); err == nil {
		dir = filepath.Dir(exe)
	}
	return programIn(name, dir, runtime.GOOS)
}

func programIn(name, dir, goos string) string {
	if strings.ContainsAny(name, `/\`) || dir == "" {
		return name
	}
	p := filepath.Join(dir, name)
	if goos == "windows" && filepath.Ext(p) == "" {
		p += ".exe"
	}
	if fi, err := os.Stat(p); err == nil && !fi.IsDir() {
		return p
	}
	return name // on the PATH, or not found
}
