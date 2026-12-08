package audio

import (
	"bufio"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"os/exec"
	"strings"
	"sync"
	"time"
)

// Player is a player program fed raw s32le frames as they come (a live
// stream, not files): the CUE of the card on this machine's output.
type Player struct {
	command string
	w       io.WriteCloser
	stopFn  func()
	done    chan struct{}

	mu     sync.Mutex
	err    error
	closed bool
	stderr []string
}

// StartPlayer runs the player of cfg (PlayCommandLine) for channels at
// rate; sink, if set, receives the stream instead.
func StartPlayer(cfg Config, channels, rate int, sink func() (io.WriteCloser, error), log *slog.Logger) (*Player, error) {
	if log == nil {
		log = slog.New(slog.NewTextHandler(io.Discard, nil))
	}
	p := &Player{done: make(chan struct{})}
	if sink != nil {
		w, err := sink()
		if err != nil {
			return nil, err
		}
		var once sync.Once
		p.command, p.w = "(in-process sink)", w
		p.stopFn = func() { once.Do(func() { w.Close(); close(p.done) }) }
		return p, nil
	}
	args, err := cfg.PlayCommandLine(channels, rate)
	if err != nil {
		return nil, err
	}
	p.command = QuoteArgs(args)
	cmd := exec.Command(program(args[0]), args[1:]...)
	cmd.SysProcAttr = procAttr()
	stdin, err := cmd.StdinPipe()
	if err != nil {
		return nil, err
	}
	stderr, err := cmd.StderrPipe()
	if err != nil {
		return nil, err
	}
	if err := cmd.Start(); err != nil {
		return nil, fmt.Errorf("%s: %w", args[0], err)
	}
	log.Info("audio player", "command", p.command, "pid", cmd.Process.Pid)
	p.w, p.stopFn = stdin, func() { terminate(cmd.Process) }
	go func() {
		sc := bufio.NewScanner(stderr)
		for sc.Scan() {
			if line := strings.TrimSpace(sc.Text()); line != "" {
				p.mu.Lock()
				p.stderr = append(p.stderr, line)
				if len(p.stderr) > 5 {
					p.stderr = p.stderr[1:]
				}
				p.mu.Unlock()
				log.Info("audio player", "says", line)
			}
		}
		exit := cmd.Wait()
		p.mu.Lock()
		if !p.closed {
			msg := "the player stopped"
			if exit != nil {
				msg += " (" + exit.Error() + ")"
			}
			if len(p.stderr) > 0 {
				msg += ": " + strings.Join(p.stderr, " / ")
			}
			p.err = errors.New(withHint(msg))
		}
		p.mu.Unlock()
		close(p.done)
	}()
	return p, nil
}

// Write sends frames to the player; it blocks while the player's buffer
// is full.
func (p *Player) Write(b []byte) (int, error) { return p.w.Write(b) }

// Close stops the player at once.
func (p *Player) Close() error {
	p.mu.Lock()
	p.closed = true
	p.mu.Unlock()
	p.w.Close()
	p.stopFn()
	select {
	case <-p.done:
	case <-time.After(2 * time.Second):
	}
	return nil
}

// Done is closed once the player program is over.
func (p *Player) Done() <-chan struct{} { return p.done }

// Err is why the player stopped by itself, nil otherwise.
func (p *Player) Err() error {
	p.mu.Lock()
	defer p.mu.Unlock()
	return p.err
}

// Command is the player's command line.
func (p *Player) Command() string { return p.command }
