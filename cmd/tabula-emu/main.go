// Command tabula-emu emulates an X32/M32 console on the network, so that
// remote apps (X32-Edit, M32-Edit, the tabula client…) can be used and
// tested without a console.
package main

import (
	"context"
	"errors"
	"flag"
	"fmt"
	"io"
	"log/slog"
	"net"
	"net/http"
	"os"
	"os/signal"
	"strings"
	"syscall"
	"time"

	"github.com/yoda-jm/tabula/pkg/buildinfo"
	"github.com/yoda-jm/tabula/pkg/emu"
	"github.com/yoda-jm/tabula/pkg/scene"
	"github.com/yoda-jm/tabula/pkg/schema"
	"github.com/yoda-jm/tabula/pkg/state"
)

// version is set at release build time.
var version = "dev"

var models = []string{"X32", "X32RACK", "X32C", "X32P", "X32CORE", "M32", "M32R", "M32C"}

func main() {
	var (
		listen    = flag.String("listen", ":10023", "UDP address to serve the console protocol on")
		model     = flag.String("model", "M32C", "console model to report: "+strings.Join(models, ", "))
		name      = flag.String("name", "tabula-emu", "console network name (reported by /xinfo)")
		firmware  = flag.String("firmware", "4.06", "console firmware version to report")
		sceneFile = flag.String("scene", "", "scene file (.scn) to load at start")
		save      = flag.String("save", "", "scene file to write the state to on exit")
		libDir    = flag.String("library", "", "directory keeping the saved scenes, snippets and presets (/save, /copy…)")
		presets   = flag.String("presets", "", "load factory presets from M32-Edit's library directory, e.g. ~/.config/.M32-Edit/Xlib")
		usbDir    = flag.String("usb", "", "directory standing for a USB stick in the console (WAV files to play, scenes to load)")
		httpAddr  = flag.String("http", "", "address of the read-only debug page, e.g. :8032 (disabled if empty)")
		unhandled = flag.String("unhandled-log", "", "append every unhandled request to this JSON lines file")
		verbose   = flag.Bool("v", false, "log every unhandled request, not only the first of each kind")
		feedback  = flag.String("feedback", "", "make buses or the main ring, to try a ring-out: bus:freq[:margin dB[:mic channel]], bus 1-16 or main, comma separated, e.g. 1:2500:4,main:3150:3:12")
		measure   = flag.Int("measure-mic", 0, "channel (1-32) hearing the PA through a room while the oscillator plays pink noise into the main L/R, to try a PA EQ")
		showVer   = flag.Bool("version", false, "print the version and exit")
	)
	flag.Parse()
	ver := buildinfo.Version(version)
	if *showVer {
		fmt.Println("tabula-emu", ver)
		return
	}

	level := slog.LevelInfo
	if *verbose {
		level = slog.LevelDebug
	}
	log := slog.New(slog.NewTextHandler(os.Stderr, &slog.HandlerOptions{Level: level}))
	log.Info("tabula-emu", "version", ver)
	if err := run(log, *listen, *model, *name, *firmware, *sceneFile, *save, *libDir, *presets, *usbDir, *httpAddr, *unhandled, *feedback, *measure); err != nil {
		log.Error("tabula-emu", "err", err)
		os.Exit(1)
	}
}

func run(log *slog.Logger, listen, model, name, firmware, sceneFile, save, libDir, presets, usbDir, httpAddr, unhandled, feedback string, measure int) error {
	model = strings.ToUpper(model)
	if !contains(models, model) {
		return fmt.Errorf("unknown model %q (known: %s)", model, strings.Join(models, ", "))
	}
	st := state.New(schema.Build(schema.Model(model)))
	header := scene.Header("tabula-emu", "")
	if sceneFile != "" {
		h, err := loadScene(st, sceneFile, log)
		if err != nil {
			return err
		}
		if h != "" {
			header = h
		}
	}

	var jsonl io.Writer
	if unhandled != "" {
		f, err := os.OpenFile(unhandled, os.O_CREATE|os.O_APPEND|os.O_WRONLY, 0o644)
		if err != nil {
			return err
		}
		defer f.Close()
		jsonl = f
	}

	fb, err := emu.ParseFeedback(feedback)
	if err != nil {
		return err
	}
	if measure < 0 || measure > 32 {
		return fmt.Errorf("-measure-mic %d: a channel 1-32", measure)
	}
	srv := emu.New(emu.Config{Model: schema.Model(model), Name: name, Firmware: firmware, UnhandledLog: jsonl, Logger: log, Feedback: fb, MeasureMic: measure}, st)
	if libDir != "" {
		n, err := srv.LoadLibrary(libDir)
		if err != nil {
			return err
		}
		log.Info("library", "dir", libDir, "items", n)
	}
	if presets != "" {
		n, err := srv.ImportM32EditPresets(presets)
		if err != nil {
			return err
		}
		log.Info("presets imported", "dir", presets, "presets", n)
	}
	if usbDir != "" {
		n, err := srv.MountUSB(usbDir)
		if err != nil {
			return err
		}
		log.Info("usb stick mounted", "dir", usbDir, "entries", n)
	}

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	if httpAddr != "" {
		ln, err := net.Listen("tcp", httpAddr)
		if err != nil {
			return err
		}
		hs := &http.Server{Handler: srv.DebugHandler(), ReadHeaderTimeout: 5 * time.Second}
		go func() {
			if err := hs.Serve(ln); err != nil && !errors.Is(err, http.ErrServerClosed) {
				log.Error("debug page", "err", err)
			}
		}()
		defer hs.Close()
		log.Info("debug page", "url", "http://"+displayAddr(ln.Addr()))
	}

	err = srv.ListenAndServe(ctx, listen)
	if save != "" {
		if serr := saveScene(st, save, header); serr != nil {
			log.Error("save", "err", serr)
		} else {
			log.Info("state saved", "file", save)
		}
	}
	return err
}

func loadScene(st *state.Store, file string, log *slog.Logger) (string, error) {
	f, err := os.Open(file)
	if err != nil {
		return "", err
	}
	defer f.Close()
	header, errs := scene.Load(f, st, "scene "+file)
	for _, e := range errs {
		log.Warn("scene line not applied", "file", file, "err", e)
	}
	log.Info("scene loaded", "file", file, "problems", len(errs))
	return header, nil
}

func saveScene(st *state.Store, file, header string) error {
	tmp := file + ".tmp"
	f, err := os.Create(tmp)
	if err != nil {
		return err
	}
	if err := scene.Write(f, st, header); err != nil {
		f.Close()
		return err
	}
	if err := f.Close(); err != nil {
		return err
	}
	return os.Rename(tmp, file)
}

func displayAddr(a net.Addr) string {
	s := a.String()
	if strings.HasPrefix(s, "[::]:") {
		return "localhost" + strings.TrimPrefix(s, "[::]")
	}
	return s
}

func contains(list []string, s string) bool {
	for _, v := range list {
		if v == s {
			return true
		}
	}
	return false
}
