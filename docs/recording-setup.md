---
title: What to install to record the audio
---

# What to install to record the audio

tabula records the console's moves with nothing else installed. To record
the **audio tracks** of the console's USB card as well (the DN32-USB of a
Midas M32, the X-USB of a Behringer X32), it runs a recorder program and
reads the samples from it. This page says, for each system, what to
install and set up, how to check it in tabula, and what the usual errors
mean. The rest is in [recording a show](recording.md).

| | Linux | macOS | Windows |
|---|---|---|---|
| Recorder | `arecord` (or `parecord`) | ffmpeg | ffmpeg |
| To install | usually nothing (`alsa-utils`) | nothing: ffmpeg is in the archive | the console's USB driver (ffmpeg is in the archive) |
| Driver for the card | none | none | Behringer / Midas USB driver |
| Tried with the console's card | yes | **not yet** | **not yet** |
| Checks before recording (Check page, Record page) | the device, its channels | only a failure of the recorder | only a failure of the recorder |

On macOS and Windows, recording works the same way in tabula, but nobody
has recorded a console's card there yet: **[test it](#check-it-in-tabula)
at home before a show depends on it**, and tell us how it went in an
[issue](https://github.com/yoda-jm/tabula/issues).

## On the console, every system

- *Setup › Card*: the card's USB mode, **32/32** to record 32 tracks
  (16/16 gives 16, and so on). The number of channels the computer sees
  follows it.
- The sample rate: **48 kHz** unless the console runs at 44.1 kHz. tabula's
  *Rate* must be the console's.
- *Setup › Routing › Card Out*: what the console sends to each track of the
  card. A track fed by nothing is recorded silent.

## Linux

**Install**: nothing, on most systems. The default recorder, `arecord`,
comes with `alsa-utils`; if `arecord` is not found, install that package
(`sudo apt install alsa-utils`, `sudo dnf install alsa-utils`…). To record
through PipeWire or PulseAudio instead, `parecord` comes with
`pulseaudio-utils` (installable on PipeWire systems too).
ffmpeg is optional, for [FLAC copies](recording.md#taking-a-show-home).

**Driver**: none. The card is a class-compliant USB audio device: plug it
in.

**Set up**:

1. `./tabula -audio-list` (or **Find devices** on the Record page) lists the
   capture devices; the console's card is marked (`<- console card?`, ★ in
   the GUI), for instance `hw:CARD=DN32USB,DEV=0` with 32 channels.
2. If `arecord` answers *Device or resource busy*, PipeWire or PulseAudio
   holds the card: turn its profile **Off** while recording, or set it to
   **Pro Audio** and record with **parecord**
   ([details](recording.md#setting-up-on-linux)).
3. *Permission denied* on `/dev/snd/…` (rare, on a system without a
   desktop session): add your user to the `audio` group
   (`sudo usermod -aG audio $USER`) and log in again.

The Check page and the Record page check the device saved: not connected,
not the console's card, another channel count. Linux is the system tabula
has been tried on with the console's card.

## macOS

**ffmpeg**: nothing to install. The macOS archive holds `ffmpeg` next to
`tabula` (a small build with only what tabula uses; its licence and
source are in `FFMPEG-NOTICE.txt`), and tabula uses the one next to it
first. The [launcher](getting-started.md#the-simplest-double-click) allows
it along with the other programs; started by hand, allow it once with the
others: `xattr -d com.apple.quarantine tabula tabula-emu ffmpeg`.

An archive without it (v0.3.0 and before), or to use your own: `brew
install ffmpeg` with [Homebrew](https://brew.sh), or a static build from
[evermeet.cx](https://evermeet.cx/ffmpeg/) put next to `tabula` (allow it
with `xattr -d com.apple.quarantine ffmpeg`). tabula takes the ffmpeg next
to it first, else the one on the PATH: delete the one of the archive to
use Homebrew's.

**Driver**: none. The card is class-compliant: plug it in.

**Set up**:

1. Open *Audio MIDI Setup* (in *Applications › Utilities*), select the
   console's card (*DN32-USB*, *X-USB*…) and check it shows **32 ins** (or
   what *Setup › Card* is set to) at **48,000 Hz**: set the format there if
   not.
2. **Microphone permission**: macOS asks before a program records any
   input. tabula is started from Terminal (or the launcher, which opens
   Terminal), so it is **Terminal** that needs it: when macOS asks
   *"Terminal" would like to access the microphone*, click **Allow**.
   Refused once? *System Settings › Privacy & Security › Microphone*: turn
   Terminal on, then quit and open Terminal again. Without it, macOS gives
   silence instead of an error.
3. On the Record page, *Recorder* is **ffmpeg** (the default on macOS).
   Click **Find devices** and pick the console's card (★). The device is a
   number (`1`, `2`…), ffmpeg's index of the card: **0 is often the Mac's
   own microphone**, which is what an empty device records. The numbers
   can change when devices are plugged in or out: check them with **Find
   devices** before a show. By hand:
   `ffmpeg -f avfoundation -list_devices true -i ""` lists them, under
   *AVFoundation audio devices*.

**Not tried yet** with a console's card. ffmpeg takes the card's own
format on macOS (tabula cannot ask it for a number of channels): tabula
reads what it sends and refuses it, saying so, when it is not the channels
and rate set on the page. If **Test the input** shows 2 channels instead
of 32, this is what to report.

## Windows

**ffmpeg**: nothing to install. The Windows archive holds `ffmpeg.exe`
next to `tabula.exe` (a small build with only what tabula uses; its
licence and source are in `FFMPEG-NOTICE.txt`), and tabula uses the one
next to it first.

An archive without it (v0.3.0 and before), or to use your own:
`winget install Gyan.FFmpeg` in a terminal, or the *release essentials*
zip from [gyan.dev](https://www.gyan.dev/ffmpeg/builds/), whose
`bin\ffmpeg.exe` goes next to `tabula.exe`.

**Driver**: install the USB driver of the console's card from Behringer
or Midas (the *X-USB* / *DN32-USB* driver for your console), then plug the
card in. ffmpeg records through DirectShow: the driver's ordinary Windows
(WDM) inputs, **not ASIO**, which ffmpeg cannot use. Those WDM inputs may
offer fewer channels than 32, depending on the driver.

**Set up**:

1. **Microphone permission**: *Settings › Privacy & security ›
   Microphone*: *Microphone access* on, and *Let desktop apps access your
   microphone* on. Without it, Windows gives silence or an error.
2. In the card's driver panel (or *Sound settings › More sound settings ›
   Recording › the card › Properties › Advanced*), set **48000 Hz**.
3. On the Record page, *Recorder* is **ffmpeg** (the default on Windows).
   Click **Find devices** and pick the console's card (★); the device is
   its name. By hand: `ffmpeg -list_devices true -f dshow -i dummy` lists
   the audio devices.
4. The first time, Windows may ask whether tabula may use the network:
   that is for the GUI, not the audio.

**Not tried yet** with a console's card. tabula asks ffmpeg for the
channels and rate set on the page, and refuses what does not match.

## Check it in tabula

On the **Record** page, in **Audio tracks**:

1. Tick *Record the audio tracks with every recording*, check *Recorder*
   and *Device* (**Find devices**: the card is marked ★), *Channels of the
   device* (32 for 32/32) and *Rate* (48000), and **Save**.
2. Click **Test the input**: it listens for three seconds and shows the
   level of every track. Play something into the console (a microphone,
   the talkback, the oscillator routed to the card) and check the levels
   move on the tracks you expect.
3. Make a short recording (**Start recording**, a minute, **Stop
   recording**) and open a few of its WAV files in Audacity or Reaper.

## Usual errors

| What tabula says | Why | What to do |
|---|---|---|
| *The recorder program is not installed* (*executable file not found*) | `arecord` is missing (Linux), or ffmpeg is not next to `tabula` (deleted, an older archive) | Install `alsa-utils` (Linux); on macOS or Windows, unpack the archive again, or install ffmpeg as above. |
| *the recorder sends 2 channels, 32 expected* | the device is not the console's card (the laptop's microphone, device `0` on a Mac), or the card shows fewer channels | **Find devices** and pick the card (★); check its mode (*Setup › Card*) and, on macOS, *Audio MIDI Setup*; on Windows, the driver's WDM inputs. |
| *the recorder sends 44100 Hz, 48000 expected* | the card (or the console) runs at another rate | Set *Rate* to the console's rate, or the card's format in *Audio MIDI Setup* (macOS) or the driver panel (Windows). |
| *Channels count non available* (Linux) | not the console's card, or another channel count | Pick the card (★); *Channels of the device* as its mode. |
| *Device or resource busy* (Linux) | PipeWire or PulseAudio holds the card | Profile **Off**, or **Pro Audio** with parecord ([details](recording.md#setting-up-on-linux)). |
| *REC ⚠ SILENT*: every track silent | the console sends nothing to the card (*Card Out* routing), or the microphone permission was refused (macOS, Windows) | Check the routing; allow the microphone as above, then start tabula again. |
| The device is not there | the USB cable, or the card's mode changed | Plug it in, **Find devices** again. |

More in [when the audio is not recorded](recording.md#when-the-audio-is-not-recorded).
