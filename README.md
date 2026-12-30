# tabula

[![CI](https://github.com/yoda-jm/tabula/actions/workflows/ci.yml/badge.svg)](https://github.com/yoda-jm/tabula/actions/workflows/ci.yml)
· [Site](https://yoda-jm.github.io/tabula/) · [Releases](https://github.com/yoda-jm/tabula/releases)

Tools for Behringer X32 / Midas M32 digital consoles, in Go.

- **`tabula-emu`** — a console emulator speaking the console's OSC protocol
  (UDP 10023), to develop and test without a console. M32-Edit connects to
  it, and a user reports X32-Mix's faders working; X32-Edit and Mixing
  Station speak the same protocol but have not been tried yet. A read-only
  HTTP page shows what it stores and every request it did not understand.
- **`tabula`** — a client that connects to a console or to the emulator and
  serves a web GUI to the laptop at the desk and to the band's phones:
  mixer, meters, channel details with headamps and a draggable EQ, routing
  with a patchbay, effects with a graphic EQ, RTA and tap tempo, scenes,
  safes and scene files, the console's USB stick, every parameter. For the
  show: a pre-show check, a patch list PDF for the venue's engineer, in-ear
  mixes on the musicians' phones, and recording and replay with the audio
  tracks of the console's USB card, markers and a setlist, audio that
  recovers by itself mid-show. After it: a replay on the laptop without the
  console, heard in step with every move, marks added and edited while
  reviewing, and the tracks compressed to FLAC, lossless (see
  [recording](docs/recording.md)). Read-only until you arm writes; undo
  takes back the last changes.
- **A concert video** — a [Claude Code](https://claude.com/claude-code)
  skill (`.claude/skills/concert-video`) turning a show's sessions into one
  YouTube video: the front-of-house sound, chapters for the songs, and the
  console as it moved, every change told in a chat (see
  [concert video](docs/concert-video.md)).

New to tabula? [Getting started and FAQ](docs/getting-started.md): first
run, opening it from a tablet or a phone, and what to do when it does not
open.

See [how the emulator simulates the console](docs/emulator.md) (audio flow,
meters, RTA, effects, linked strips), [the pages of the GUI](docs/gui.md) and
[docs/PLAN.md](docs/PLAN.md) for the roadmap.

## Screenshots

**tabula**, the mixer of a show, with the names and colours of the console:

![The tabula mixer: inputs 1-16 with their scribble strips, meters, faders and mutes](docs/img/mixer.png)

A channel, with its EQ curve and the RTA behind it, and a musician's in-ear
mix on a phone:

<p>
<img src="docs/img/channel.png" width="68%" alt="The Channel page of a vocal: config, preamp with its headamp, and the EQ with the RTA after the EQ">
<img src="docs/img/in-ear-mix.png" width="28.5%" alt="A musician's in-ear mix on a phone: one tall fader per source and their own volume">
</p>

**tabula-emu**, its debug page: the connected clients and their meter
subscriptions, the requests it did not understand, and every parameter:

![The tabula-emu debug page: clients, subscriptions, unhandled requests and the state](docs/img/emulator.png)

## Status

Pre-release: [v0.4.0](https://github.com/yoda-jm/tabula/releases/tag/v0.4.0)
(26 December 2026), what changed in the [changelog](CHANGELOG.md). The
parameter schema covers every node of a scene file and round-trips real
scenes byte for byte. Some of what tabula does to a console has been
checked only against the emulator (below): try it before a show depends on
it.

### Tried on a real console

On a Midas M32C with a DL32 stage box, from a Linux laptop:

- connecting, the full sync, and every move of the console followed and
  recorded at three shows (sessions of an hour and more);
- writes from the GUI, once armed;
- the audio tracks of the console's DN32-USB card, through `arecord`
  at a show (17 tracks, two sets of an hour, no dropout);
- after the show, on those recordings: FLAC compression, the local replay
  with CUE, markers, YouTube chapters, the concert video.

Checked against `tabula-emu` only so far, so try them on your console
before a show depends on them:

- the guided soundcheck (experimental);
- replaying a session onto the console, and the virtual soundcheck;
- the console's USB stick (player, backup recording) and loading scene files;
- the read-back of changes lost on the Wi-Fi, and the audio recovering by
  itself mid-show (simulated);
- live CUE (with a simulated card);
- recording through ffmpeg on macOS and Windows;
- X32 consoles: only an M32C has been tried. Of the remote apps, M32-Edit
  runs against `tabula-emu` and a user reports X32-Mix's faders working;
  X32-Edit and Mixing Station have not been tried.

Tried something of this list? Please say how it went
([contributing](CONTRIBUTING.md)).

## Download

The current release, [v0.4.0](https://github.com/yoda-jm/tabula/releases/tag/v0.4.0),
has the same archives. Latest build of `main` (both programs, GUI included):
[Linux x86-64](https://github.com/yoda-jm/tabula/releases/download/latest/tabula-linux-amd64.tar.gz) ·
[Linux ARM64](https://github.com/yoda-jm/tabula/releases/download/latest/tabula-linux-arm64.tar.gz) ·
[Linux ARM](https://github.com/yoda-jm/tabula/releases/download/latest/tabula-linux-arm.tar.gz) ·
[macOS Apple silicon](https://github.com/yoda-jm/tabula/releases/download/latest/tabula-darwin-arm64.tar.gz) ·
[macOS Intel](https://github.com/yoda-jm/tabula/releases/download/latest/tabula-darwin-amd64.tar.gz) ·
[Windows](https://github.com/yoda-jm/tabula/releases/download/latest/tabula-windows-amd64.zip).
Versioned releases: [releases page](https://github.com/yoda-jm/tabula/releases).
To try it, unpack an archive and double-click `Start tabula demo` (`.command`
on macOS, `.bat` on Windows, `.sh` on Linux): the emulator with a demo band,
tabula, and a QR code that connects a tablet
([getting started](https://yoda-jm.github.io/tabula/getting-started.html)).
The macOS and Windows archives also hold a small LGPL build of
[ffmpeg](https://ffmpeg.org), which records the audio tracks there (see
[what to install to record the audio](docs/recording-setup.md)).

## Quick start

```sh
go run ./cmd/tabula-emu -scene testdata/scenes/demo.scn -http :8032
```

Then point M32-Edit (or another remote app) at this machine's IP and open
<http://localhost:8032> to see the state, the traffic and every request the
emulator did not handle. `testdata/scenes/demo.scn` is a real show with
made-up names. To have your own scenes in the console's scene slots, copy
them into `var/library` (git ignores `var/`) as `scene-00.scn`,
`scene-01.scn`… and add `-library var/library`. `-usb testdata/usb` puts a
USB stick in it, whose WAV files the console's player plays (silently).

To drive it (or a real console) from a browser:

```sh
make build                      # GUI (needs Node 22) + binaries in bin/
./bin/tabula -console 127.0.0.1 # or the console's IP; -http :8033 to reach it from a phone
```

and open <http://localhost:8033>. tabula starts **read-only**: arm writes
(top right) to move faders on the console.

## Build

```sh
make build   # cd web && npm ci && npm run build, then go build -o bin/ ./cmd/...
make test    # go test ./... and the GUI tests (they run go run ./web/fixture: every page is rendered from the demo show)
make dev     # emulator + tabula + Vite dev server with hot reload (http://localhost:5173)
```

The GUI lives in `web/` (React, TypeScript, Vite) and is embedded in the
`tabula` binary; a plain `go build` without it serves a page saying so.
`tabula -web-dir web/dist` serves the GUI from that folder instead of the
one built in (a GUI just rebuilt, without rebuilding tabula).

## Contributing

Reports from a real console or a remote app are as welcome as code: see
[CONTRIBUTING.md](CONTRIBUTING.md), and the issue forms.

## Name

*Tabula* is Latin for board or table — a mixing desk is a *table de mixage*.

## License

tabula is free software under the [GNU AGPL, version 3 or later](LICENSE).
The ffmpeg in the macOS and Windows archives has its own licence, the LGPL
(`FFMPEG-NOTICE.txt`, next to it). The licences of what tabula contains
(React, `qrcode-generator`, Vite, Go) are in
[THIRD-PARTY-NOTICES.txt](THIRD-PARTY-NOTICES.txt).

The protocol work relies on Patrick-Gilles Maillot's *Unofficial X32/M32 OSC
Remote Protocol* and his [X32 tools](https://github.com/pmaillot/X32-Behringer)
(GNU GPL, version 3 or later): thank you.
