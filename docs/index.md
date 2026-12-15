---
title: tabula
---

# tabula

Tools for **Behringer X32 / Midas M32** digital consoles, written in Go.

**New here? [Getting started and FAQ](getting-started.md)**: from the
download to tabula on a tablet, and what to do when it does not open.

## Download

The current release is **[v0.3.0](https://github.com/yoda-jm/tabula/releases/tag/v0.3.0)**
(13 November 2026), [new in it](#new-in-v030) below. Its page has the same
archives as this table, built from the released code.

The latest build, made from the main branch each time its tests pass:

| System | Download |
|---|---|
| Linux, x86-64 | [tabula-linux-amd64.tar.gz](https://github.com/yoda-jm/tabula/releases/download/latest/tabula-linux-amd64.tar.gz) |
| Linux, ARM 64-bit (Raspberry Pi 3/4/5 with a 64-bit system) | [tabula-linux-arm64.tar.gz](https://github.com/yoda-jm/tabula/releases/download/latest/tabula-linux-arm64.tar.gz) |
| Linux, ARM 32-bit (Raspberry Pi 2 or later with a 32-bit system) | [tabula-linux-arm.tar.gz](https://github.com/yoda-jm/tabula/releases/download/latest/tabula-linux-arm.tar.gz) |
| macOS, Apple silicon | [tabula-darwin-arm64.tar.gz](https://github.com/yoda-jm/tabula/releases/download/latest/tabula-darwin-arm64.tar.gz) |
| macOS, Intel | [tabula-darwin-amd64.tar.gz](https://github.com/yoda-jm/tabula/releases/download/latest/tabula-darwin-amd64.tar.gz) |
| Windows, x86-64 | [tabula-windows-amd64.zip](https://github.com/yoda-jm/tabula/releases/download/latest/tabula-windows-amd64.zip) |

Each archive holds both programs, `tabula-emu` and `tabula`, with the web GUI
built in: unpack it and run them, nothing to install. To try it, double-click
the launcher next to them (`Start tabula demo.command` on macOS,
`Start tabula demo.bat` on Windows, `Start tabula demo.sh` on Linux): it
starts the emulator with a demo band and tabula, and shows a QR code that
connects a tablet ([getting started](getting-started.md#the-simplest-double-click)). Checksums:
[SHA256SUMS](https://github.com/yoda-jm/tabula/releases/download/latest/SHA256SUMS). On macOS, the binaries are not signed: allow
them once with `xattr -d com.apple.quarantine tabula tabula-emu`.

**Recording the audio tracks** (optional) needs a recorder program that is
not in the archives ([what to install, step by step](recording-setup.md)):

- Linux: `arecord`, from alsa-utils, already there on most systems.
- macOS: [ffmpeg](https://evermeet.cx/ffmpeg/), a static build: unzip
  `ffmpeg` next to `tabula` (allow it with
  `xattr -d com.apple.quarantine ffmpeg`), or `brew install ffmpeg`.
- Windows: [ffmpeg](https://www.gyan.dev/ffmpeg/builds/), the *release
  essentials* zip: put its `bin\ffmpeg.exe` next to `tabula.exe`, or
  `winget install Gyan.FFmpeg`.

Other builds are listed on [ffmpeg.org](https://ffmpeg.org/download.html).
tabula finds the program on the PATH or next to itself. Recording the
console's card through ffmpeg on macOS and Windows has not been tried yet:
test it before a show ([recording](recording.md#on-macos-and-windows)).

Versioned releases, with their notes, are on the
[releases page](https://github.com/yoda-jm/tabula/releases).

## New in v0.3.0

Show safety, the mixing pages and a patch list, three weeks after v0.2.0
(every change in the
[changelog](https://github.com/yoda-jm/tabula/blob/main/CHANGELOG.md)):

- **Before the show**: a [Check](gui.md#check) page says what would spoil
  it (card mode and sample rate, audio device, disk space for the show's
  length, power and sleep, the console's USB stick, the phones), each with
  what to do. The [Patch list](gui.md#patch-list) makes the PDF for the
  venue's sound engineer.
- **During the show**: audio that stops mid-show (a cable, a console
  reboot) starts again by itself in the same files, and a recording where
  every track is silent raises an alarm; the audio records even without
  the console link; a backup recording on the console's USB stick; changes
  lost on the Wi-Fi are read back from the console. Markers from any page,
  and a setlist: one tap marks the next song.
- **Mixing**: a patchbay of every signal path, solo, mute groups,
  talkback and the oscillator, an EQ to drag on its curve, a Meters page
  with gain reduction and DCAs, undo, copying a channel's settings, your
  own layers and DCA spill, scene safes and snippet filters, scene files
  kept on the laptop with a backup before every load, the console's USB
  stick.
- **After the show**: take a session home as one zip or onto a USB disk, in
  WAV or FLAC, or play it back through the console for a virtual
  soundcheck.
- **For the band**: the Access page says whose phone is online, and links
  use the laptop's name so they survive a new IP address.
- **The emulator** applies scene safes and snippet filters, loads presets
  and shows from its USB stick, and answers X32-Mix's fader subscriptions
  (thanks to @mbachurin, who reported and first fixed it).

Most of it has been tried against the emulator only: try it with your
console before a show depends on it.

## tabula-emu — a console on your laptop

`tabula-emu` speaks the console's OSC protocol on UDP port 10023, so remote
apps can connect to it as if it were a console: M32-Edit and the tabula
client are checked against it, and a user reports X32-Mix's faders
working; X32-Edit and Mixing Station speak the same protocol but have not
been tried yet. Use it to prepare a show offline, to develop and
test software, or to learn the console without one.

```sh
tabula-emu -scene my-show.scn -save my-show.scn -http :8032
```

- `-scene` loads a scene file at start, `-save` writes the state back on exit.
- `-http` opens a **read-only debug page**: every parameter (searchable), the
  connected clients, the traffic, and every request the emulator did not
  understand — connect an editor and see what is missing.
- `-unhandled-log file.jsonl` appends every unhandled request to a file.
- `-library dir` keeps the scenes, snippets and presets saved with `/save`
  (from an editor's library pages) in a directory, one file each
  (`scene-07.scn`, `snippet-03.snp`…). A scene file copied there as
  `scene-NN.scn` fills slot NN, ready to recall from an editor or from
  tabula's Scenes page.
- `-usb dir` puts a USB stick in the console: the folder stands for it, its
  WAV files play (time running, previous/next, fast forward and rewind,
  folder mode, no sound) and its scenes, snippets, presets and shows load,
  as the console's USB recorder does
  ([details](emulator.md#usb-stick)); try `-usb testdata/usb`.
- `-model` picks what `/info` reports: X32, X32RACK, X32C, X32P, X32CORE, M32, M32R, M32C;
  `-firmware` the firmware version (4.06 by default), `-name` the console's
  network name.
- `-listen` the UDP address served (`:10023` by default; `127.0.0.1:10123`
  for a second emulator on the same machine).
- `-v` logs every unhandled request, not only the first of each kind.

![The debug page: the connected clients and their meter subscriptions, the requests the emulator did not understand, and every parameter](img/emulator.png)

### What works today

- Every parameter of a scene file: configuration and routing, 32 channels,
  8 aux ins, 8 FX returns, 16 buses, 6 matrices, main LR and mono, 8 DCAs,
  FX slots with the parameters of all 61 effects, outputs, 128 headamps.
- `/info`, `/xinfo`, `/status`, get and set of every parameter (enums by
  name or index, floats quantized to the console's known values), node sets
  with multiple type tags, `/node`, `/` (echoed), and `/xremote`: changes
  are pushed to the other connected clients.
- Real scenes round-trip byte for byte, also when dumped over the network
  with Patrick-Gilles Maillot's `X32GetScene`.
- The scene, snippet and preset library: `/save`, `/load`, `/copy`,
  `/delete`, `/rename`, `/add`, `/showdump`.
- Preferences and status (`/-prefs`, `/-stat`, `/-show`, `/-libs`, `/-usb`,
  `/-urec`, `/-action`…), as the editors query them when connecting.
- Meters (`/meters/0…16`) with synthetic levels that follow the mix, and
  `/subscribe`, `/formatsubscribe`, `/batchsubscribe` (meters, and strip
  parameters such as the faders X32-Mix asks for), `/renew`,
  `/unsubscribe`.
- The RTA of the source an editor selects (a channel, a bus, a graphic EQ…),
  shaped by the low cut, the EQ and the graphic EQ.
- Linked channels, aux inputs, FX returns, buses and matrices kept in step
  as the console does, following the link options.
- The USB stick's player (winding too) and file browser, from a folder
  (`-usb`), loading its scenes, snippets, presets and shows, and its
  recorder (timed, nothing written).
- Scene safes and snippet filters on a recall.

**[How the emulator simulates the console](emulator.md)**: audio flow,
meters, RTA, effects, exactly what linking two strips does, and what scene
safes and snippet filters keep on a recall.

## tabula — the client

`tabula` connects to a console (or to `tabula-emu`) and serves a web GUI,
from the same binary, to any browser on the network — a laptop at the desk
or a phone on stage.

```sh
tabula -console 192.168.1.62 -http :8033
```

![The mixer: inputs 1-16 of a show with the names and colours of the console, meters, faders and mutes](img/mixer.png)

- **Mixer**: banks of strips (inputs, aux and FX returns, buses, matrices
  and mains, DCAs) with scribble strips in the console colours, meters,
  faders, solos, mutes and pans, the mute groups and Clear solo; linked
  pairs show as one stereo strip, and a strip silenced by a mute group or a
  DCA says so; a thin bar beside each meter shows the gain reduction of the
  strip's gate and compressor. Your own layers of strips, and the spill of
  a DCA.
- **Meters**: every level of the console at once (inputs, aux ins, FX
  returns, buses, matrices, mains, DCAs) with their gain reductions and a
  clip light that stays lit until cleared.
- **Monitor**: what is soloed and how (PFL/AFL, exclusive), the monitor's
  level, source and dim, talkback A and B, and the oscillator.
- **Channel**: everything about one strip — config, preamp with the headamp
  feeding it (which input, gain, phantom power), gate and dynamics with
  their level and gain reduction meters, EQ with its (approximate) response
  curve and the RTA, sends with the bus names; **Copy to…** copies its EQ,
  dynamics, sends… to other strips in one step.
- **Routing**: a patchbay drawing every path from the stage box inputs to the
  stage box outputs and the card tracks, to check at a glance where a
  signal goes; the input patch (which stage box input feeds which channel,
  with its headamp), the outputs and where each one goes, and what each
  output port carries — AES50 A and B (a DL32's outputs), the card's tracks,
  P16, aux, AES/EBU — with the names of the buses, matrices and channels.
- **Patch list**: a PDF of the inputs and outputs to give to the venue's
  sound engineer: each channel with its stage box socket and phantom power,
  each box output with what it carries, and a note per row (the mic, the
  stand). Made in the browser from the console's routing, *Generated by
  Tabula* across each page.
- **FX**: the 8 effect slots and where each is used (fed by a bus,
  inserted on a strip), an editor per slot with the effect's parameters, and
  a graphic EQ editor with the RTA behind the bands; the RTA also shows
  behind a channel's EQ curve. **Tap tempo** for the delays and
  modulations: tap on the beat (or the T key), type a tempo, or take the
  song's from the setlist, and the delay's time follows at a note value of
  it (1/4, 1/8., 1/4T…).
- **Scenes**: the scenes, snippets and presets the console holds; recall
  (after a confirmation), save, rename, copy and delete them, load channel
  presets onto a strip and effect presets into a slot; the scene safes and
  snippet filters, to choose what a recall leaves alone. **Scene files**:
  `.scn` files kept on the laptop (a show prepared in M32-Edit), loaded into
  the console in one go, and the console saved as one; before anything
  overwrites the console's settings, they are saved as a backup to load
  back.
- **USB**: the console's USB stick and player: browse its folders, play a
  WAV file (pause, stop, previous, next, fast forward, rewind), load a
  scene, snippet, preset or show from it.
- **Browser**: every parameter of the console as a tree of its paths
  (`ch` → `01` → `eq` → `1`), searchable by path or value, each with an
  editor; values can also be typed as on the console (`-6`,
  `1k20`, `GATE`).
- **Check**: a pre-show check of what would spoil the show: the console and
  the link to it, the card's mode and sample rate against the audio
  settings, the audio device, the disk space for the show's length, the
  power, sleep, the console's USB stick and the phones, each with what to
  do.
- **Record**: record a show (snapshot plus every change, with markers) and
  replay it onto the console or the emulator. With the console's USB card,
  the audio tracks are recorded too, one WAV file each, in sync with the
  console moves, ready for Audacity or Reaper; the console can keep a stereo
  backup on its own USB stick. Audio that stops mid-show starts again by
  itself in the same files, a silent recording raises an alarm, and the
  audio records even without the console link. Markers from any page, and
  a setlist: one tap marks the next song. A session goes home as one zip or
  onto a USB disk, in WAV or FLAC, and its tracks can play back through
  the console for a virtual soundcheck. **Replay locally**, without the
  console: every page follows the show as it was, the input meters follow
  the recorded tracks, and the stereo out or the tracks you choose play on
  the laptop in step; SOLO cues a channel's raw track in the phones, as an
  engineer checks a source. Mark the moments while reviewing, and rename,
  move or remove the markers afterwards; the markers export as YouTube
  chapters. A session's tracks can be compressed to FLAC in place,
  lossless, at about half the size. See [recording a show](recording.md).
- **Concert video**: with Claude Code, the `concert-video` skill of the
  repository turns a show's sessions into one YouTube video: the
  front-of-house sound, chapters for the songs, and the console drawn as it
  moved (faders, mutes, meters, EQ over the RTA, compressors, effects) with
  every change told in a chat. See [concert video](concert-video.md).
- **In-ear mixes for the band**: each musician scans a QR code and gets
  their own mix on their phone, and nothing else; viewers watch without
  touching; the Access page shows whose phone is online. Links use the
  laptop's name (`actarus.local`) when the network answers for it, so they
  survive a new IP address. An optional engineer password protects full
  control, on the laptop too. See [access](access.md).
- **Connect**: find consoles on the network or type an address.

<p>
<img src="img/channel.png" width="68%" alt="The Channel page of a vocal: config, preamp with its headamp, and the EQ with the RTA after the EQ">
<img src="img/in-ear-mix.png" width="28.5%" alt="A musician's in-ear mix on a phone: one tall fader per source and their own volume">
</p>

The patch list of the demo band: the page where the notes are typed, and
the PDF it makes for the venue's sound engineer
([download the example](examples/patch-list-the-demo-band.pdf)).

<p>
<img src="img/gui-patchlist.png" width="59%" alt="The Patch list page: the title, the stage box, a note per channel">
<img src="img/patchlist-pdf.png" width="37%" alt="The patch list PDF: 16 inputs and 16 outputs of the demo band on one A4 page, Generated by Tabula across it">
</p>

It is **read-only** until writes are armed, after a confirmation: on a real
console, nothing moves by accident; **↶ Undo** takes back the last changes
made from tabula, and writes that can stop a show (clock, network, card,
initialize) ask first. On a weak Wi-Fi, tabula reads the console back
slowly to catch the changes lost on the way, and tells how the link is
doing. **[Every page of the GUI](gui.md)** in
detail. `-record` records from the start, for unattended recording of a
concert: the audio at once when its tracks are on, the console as soon as
it is synced (asking it again until it answers, when the laptop starts
first or the Wi-Fi is not up yet) (`-audio-device hw:CARD=X32,DEV=0
-audio-tracks 1-16` adds the audio).

**The log** goes to the terminal and to `tabula.log` in the sessions
directory, kept across runs (appended; over 10 MB it starts again, the
previous one kept as `tabula.log.1`): after a show, the terminal tabula ran
in is often gone. `-log file` puts it elsewhere, `-log none` keeps it in
the terminal only. Its first line has the version and the command line;
the Connect page says where it is.

Later: more band-specific screens.

## Reference

The protocol work relies on Patrick-Gilles Maillot's *Unofficial X32/M32 OSC
Remote Protocol* and his tools: <https://sites.google.com/site/patrickmaillot/x32>.

Source code: <https://github.com/yoda-jm/tabula>
