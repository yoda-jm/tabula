# Changelog

## Unreleased

### tabula
- **The menu is grouped by moment of the show**: the nine pages used while
  it runs stay in the bar, one tap away (on a phone too, in two rows, with
  nothing to scroll); the others are under **More**.
- **My volume stands apart on the musician's page**: it goes down to the
  bottom of the screen, and the bar that slides through the sources stops
  before it. On a phone that bar shows the colours alone, not two letters of
  each name.
- **A phone on its side** shows the mixer and the in-ear mix without
  scrolling down, even in the little height an app's own browser leaves: the
  menu is on one row, the buttons of a strip sit beside its fader, and *My
  volume* and its mute stay in view.
- **A much lighter page for phones**: a musician's phone downloads about
  90 KB instead of 660 KB, the engineer's about 150 KB. The pages for before
  the show follow in the background, so they open even if the Wi-Fi is lost
  or tabula is updated afterwards.
- **A QR code connects one device, then is used up**. On the Access page,
  **Connect a device** shows a code that works once, within 15 minutes, and
  the page says at once which device took it. Every phone is listed under
  its person (*Safari on iPhone*, last seen) and is disconnected on its
  own, or all of a person's at once, open pages included.
- **A device that cannot scan** opens a short address (`/c`) and types 8
  digits, shown next to the QR code: the same code, used up with it. Wrong
  digits are limited. A click on the QR code fills the screen with it.
- **Links made before connect nobody any more**, printed QR codes included.
  Phones that opened one stay connected and are listed once they load the
  page, within 30 days.
- **Sign out all the others** for the devices signed in with the engineer
  password, whose last use is remembered when tabula stops.
- **HTTPS for the engineer's devices**, with nothing to install and no
  Internet: with `-https :8443`, tabula makes its own certificate and also serves
  the pages there. An engineer's code leads there, and so does the sign-in page
  on another device: the password and what gives full control cannot be
  read on the Wi-Fi. The browser warns about the certificate the first
  time. Musicians' codes stay on plain HTTP, without a warning. It is
  off unless asked for: `tabula -http :8033 -https :8443`, which the
  demo launchers do. `-https-cert` uses a certificate of your
  own.
- **What a scene file changes, before it is loaded**: **Load…** compares the
  file with the console as it is now and tells first what can hurt or
  silence a show (+48 V, preamps and faders going up, mutes, patch, effects
  replaced), then every change strip by strip. Looking needs no armed
  writes and sends nothing (`GET /api/scenefiles/{file}/changes`).
- **Initialize**, a new tab of the Scenes page: the console's three ways
  of starting over (the console's mix, the show's cues, scenes and
  snippets, the presets), each after a confirmation, with armed writes;
  the mix is saved as a backup scene file first
  (`POST /api/library/init`). `tabula-emu` now honours `/-action/initlib`
  and `/-action/initshow`.
- **↷ Redo**, next to Undo (Ctrl+Shift+Z, ⌘⇧Z, Ctrl+Y), does the last
  undone change again, until the next change made from tabula
  (`POST /api/redo`). Like Undo, it leaves a value someone else has
  changed since. Neither is refused any more when the console only rounded
  a value one position away from what tabula sent.

### Fixes
- **Fixed: empty pages in browsers from before Safari 15.4 or Chrome 92**:
  the Access page opened for a tablet, the Access page once a device had
  used its code, and the guided soundcheck.
- **Two actions at the same moment**, from two devices for instance:
  - a recording started while the last one is being stopped waits for the
    card, instead of opening it a second time (it could be recorded
    without its audio);
  - a session whose files are still being finished is not deleted,
    edited, copied or opened;
  - of several replays to the console asked for together, one runs and
    the others are refused;
  - a replay to the console waits for the scene file being loaded to be
    over: it is refused until then, as the load is during a replay;
  - a console chosen while a local replay is being opened is the one
    connected to: the local replay gives up;
  - of two CUE choices for this machine's output, the last one plays: the
    first no longer plays on with nothing to stop it.
- **Listening without recording starts again** after a recording ended by
  a disconnection, as it does after Stop.
- **A person just added on the Access page could be missing from the list**
  until the next change, when added in the first second.
- **Wrong passwords from other devices no longer lock out the machine
  running tabula**: the limit of 30 a minute for all devices together left
  it waiting too, right password included. It keeps its own limit (5 in a
  row).
- **Undo no longer takes back someone else's change**: when a value has
  changed since the step (on the console, by a musician, by a recall),
  the step is not undone and says so; the steps before it stay.
- **Fixed: a request without end could fill tabula's memory.** Any device
  on the network could send `/api/login` a body of any size (600 MB took
  tabula from 32 MB to 2.3 GB): API requests now hold 2 MiB at most.
- **Fixed: a write to a console that had stopped answering was accepted**,
  shown on the page and recorded in the session as a change; it is now
  refused (409) until the console is back.
- **Fixed: `{"value": true}` on a fader set it to +10 dB**: true and
  false are values for switches only.
- **An audio device chosen from another device** (an engineer link or
  session) must be one of the list, to record from or to play to; a
  device typed by hand is chosen on the machine running tabula, like a
  custom command.
- **Loading a scene file** sends its scene settings only: a line of
  anything else (the console's preferences, a command) is skipped and
  listed.
- **A session whose `meta.json` names a track outside its folder** is
  refused when opened.
- **No page of another site shows tabula in a frame** (`X-Frame-Options`,
  `frame-ancestors`), to have its buttons clicked unseen.
- **The CSV export** writes a marker or a name starting with `=`, `+`,
  `-` or `@` after an apostrophe, so a spreadsheet does not read a formula.
- **`nan` and `inf` are no longer values**: typed for a fader, they set it
  to -oo or +10 dB.
- **A replay onto the console** refuses a speed outside 0.25 to 16 and a
  start outside the session (400); stopping it answers once it has
  stopped.
- A control character in a name is written as a space, as in scene files;
  a recording's note holds 500 characters at most; the command shown for a
  device with an apostrophe in its name is quoted right.

### Development
- **The *latest* release is always the last commit of main**: when several
  changes were merged in a row, the build of an older one could end last
  and replace the newest.
- **More checks on GitHub**: `staticcheck`, a linter for the GUI
  (`npm run lint`), a musician's phone tested in a real browser against the
  emulator (`npm run e2e`), known vulnerabilities (`govulncheck`,
  `npm audit`) and, every week, fuzz tests of what reads files and packets.
- **React 19, Vite 8, vitest 5** for the GUI. The oldest browsers it is
  built for stay the same, and are now written in `web/vite.config.ts`:
  Safari 14, Chrome 87, Firefox 78.

### Licence
- **A link to the source code** in the GUI, for everyone who uses it: under
  *This tabula* on the Connect page, in a musician's Options, at the bottom
  of a viewer's pages.
- **`THIRD-PARTY-NOTICES.txt`**, also in the release archives: the licences
  of React, `qrcode-generator`, Vite and Go, and the credit to Patrick-Gilles
  Maillot.

### Docs
- **Contributing**: `CONTRIBUTING.md` (build, the checks CI runs, code
  style, docs with each change), issue forms (bug, remote app or console
  compatibility with `unhandled.jsonl`, idea) and a pull request template.
- The README and the site's front page say what has been tried on a real
  console (an M32C: three shows, the GUI's writes) and what only against
  `tabula-emu`.

## v0.4.0 — guided soundcheck, live CUE, local replay

### Licence
- **tabula is free software under the GNU AGPL, version 3 or later**
  (`LICENSE`, also in the release archives).

### Release archives
- **A double-click launcher of the demo** in each archive:
  `Start tabula demo.command` (macOS), `Start tabula demo.bat` (Windows),
  `Start tabula demo.sh` (Linux), with the demo band, `demo.scn`. It starts
  the emulator and tabula open to the network, keeps their files in a
  `demo` folder, opens the browser on **Connect a tablet** once tabula
  answers, and stops both when its window closes. On macOS it also lifts
  the quarantine of the programs.
- **ffmpeg in the macOS and Windows archives**, for recording the audio
  tracks without installing anything: FFmpeg 9.1 built from its release
  source by `scripts/ffmpeg.sh` (SHA-256 checked), LGPL only, with only
  what tabula uses (the system's audio input and output, PCM, WAV, FLAC,
  the resampler): under 2 MB. `FFMPEG-NOTICE.txt` next to it gives its
  licence, source and configure line. Built by the CI (macOS runner for
  macOS, mingw-w64 for Windows), cached until the script changes.

### tabula
- **The M32C's general settings are read**: `/-prefs` (clock rate) and
  `/-stat` (RTA source, USB stick) were refused whole, a warning each
  time, because the console writes values tabula did not know. The check
  before the show compares the console's real sample rate again.
- **No more false "change lost on the network"**: a fader read back as the
  same dB value, rounded by the console's text, is no longer a change.
- `/-action`, the console's commands, is no longer read back, nor its
  `setrtasrc -1` logged as a warning.
- **A recorder program next to tabula comes first**: ffmpeg (ffmpeg.exe)
  in tabula's folder is used before the one on the PATH.
- **Connect a tablet**: the Access page opened as `#/access/tablet` starts
  with an engineer link named *Tablet* (made the first time, then kept),
  its QR code with this computer's IP address, and the address to type.
- **Guided soundcheck** (experimental): a Soundcheck page takes the engineer, or a
  trainee, through a soundcheck. Each chosen channel gets an instrument
  profile and its mic (the most used first, guessed from the name), and
  a *Starting points* screen derives from them the phantom, a starting
  gain, a gentle EQ that only adds what the mic does not do, and the
  dynamics of the whole stage (one compressor per source, the bass
  compressed once as a group, keyed gates on kicks and toms, no snare
  gate, limiters alone on the in-ears), checks the console against
  them and applies them; the steps are ticked (or *Quick
  baseline*, *Full soundcheck*, *Learning*), then one screen per step and
  channel says what to do and why: the line check finds the signal and
  raises an alert when another channel has signal too (crossed lines), the gain shows the last minute's peak
  against the profile's target and sets the headamp with a click, the low
  cut is set as the profile suggests. Each vocal mic is rung out before
  the band, its gain at service level first: in the PA (the main's RTA,
  cut on the mic's own EQ), then in its wedge (the bus's RTA, cut on the
  bus EQ), the ringing frequency marked as it pops up; then all the mics
  open together. The channels, listed at the top with a
  green tick once done, go in any order: next, or a tap on one. A summary and a text report at the end. It proposes, never raises
  a level by itself (`lib/guided.ts`).
- **Guided soundcheck presets** in one JSON file,
  `web/src/data/soundcheck-presets.json` (fields in
  `docs/soundcheck-presets.md`): instruments, the words that recognise
  them and their mics in channel names, mics and DIs, the most used mics,
  starting EQ, gates and compressors, toms and buses, for an engineer to
  review and edit. `pkg/guided` reads and checks it with Go's standard
  library: unknown fields, ids that refer to nothing, values the console
  does not have.
- **PA EQ on pink noise**: the soundcheck's front of house step plays
  pink noise into the main L/R, averages a room mic's RTA over several
  places, takes the mic's response out (measurement mics, with their
  calibration file, or vocal mics as a fallback, from 150 Hz to 8 kHz)
  and fits up to four broad bands on the main EQ, mostly cuts, to apply
  with a click. `tabula-emu -measure-mic 32` makes a channel hear the PA
  through a room, to try it.
- **Ringing buses in the emulator**: `tabula-emu -feedback 1:2500:4`
  makes bus 1 ring at 2.5 kHz, 4 dB over unity: one RTA band far above
  the rest, stopped by a deep enough cut on the bus EQ or by muting it.
  `main:3150:3:12` makes the main L/R ring through channel 12's mic once
  its fader is up, stopped by a cut on the channel's EQ too.
- **Live CUE**: a new CUE page listens to a channel of the console's card
  live, as it is captured, on the phone or computer showing the page or
  on the machine running tabula (its headphones): tap a channel, or a
  stereo pair (main L/R, a matrix pair sent to the card: the front of
  house from anywhere in the room). The raw signal, after the headamp and
  before EQ, dynamics and fader, as the page explains, with its latency
  (0.2 to 0.6 s on a phone, about 50 ms on tabula's machine). It listens
  to the recording's capture, or **Listen without recording** captures
  the card and writes nothing; a recording starting takes the card over
  and listening goes on with it. Each listener gets a copy of its
  channels as the stream is read and loses audio when late: the
  recording never waits. `/api/cue…`; `audio.Capture.Tap`,
  `Options.Monitor`, `audio.StartPlayer`.
- **Tap tempo** on the FX page, for the delays and the modulations: tap
  TAP or the T key on the beat, type a tempo, or take the song's from the
  setlist. The delay's `Time` (or a speed in Hz) is set to a note value of
  it, 1/4 unless another is chosen (1/8., 1/4T…); the last four intervals
  are averaged, and a pause or a tap off the beat starts a new tempo. The
  console's own tap, a user button on an effect's `Time`, takes the last
  interval alone.
- **Replay locally**: a session plays back on the laptop without the
  console. tabula starts a session console (its emulator, holding the
  session) and connects to it: every page follows the show as it was,
  the input meters follow the recorded tracks, and the stereo out (when
  recorded) or a track plays on the laptop, in step. A band on every
  page: play, pause, seek, speed, listen, back to the console (writes
  disarmed). Listen takes any tracks, each left, centre or right; SOLO
  CUEs the raw track of a channel in the phones, as an engineer checks a
  source, then the choice is back. ⏮ ⏭ go to the markers and the songs,
  ⚑ Mark (M) adds one to the session while reviewing it.
- A **mark editor**, in the Local replay band and in a session's details:
  markers renamed, moved, removed or added, saved at once
  (`PUT /api/sessions/{name}/markers`). `/api/local/…`; the emulator takes
  input levels from outside (`emu.Config.Inputs`).
- **Compressing a session's tracks** to FLAC in place, lossless, about half
  the size of live tracks: **Compress** in a session's details, or after
  every recording (audio settings). tabula writes and reads FLAC itself
  (no ffmpeg), each track checked against its WAV (length, MD5 of the
  samples) before the WAV goes; one track at a time in the background,
  waiting while recording or while the session is in use. Replays, the
  virtual soundcheck, the local replay and the exports read FLAC tracks
  as WAV ones; taken home as recorded, they become WAV again.
  `/api/sessions/{name}/compress`, `/api/compress`, `compress` in
  `audio.json`.
- **YouTube chapters** export of a session (its details, or
  `export?format=chapters`): the markers as `HH:MM:SS : label` lines at
  their time in the audio, the first at 00:00:00 and 10 s apart at least
  as YouTube wants them, a setlist's numbering and tabula's own markers
  (console, audio gaps) left out. `session.AutoMarker` tells those.
- The setlist takes a **tempo per song**, typed after its name (*Opening
  120 bpm*): the FX page sets it to the effects with one tap. `Setlist`
  has `tempos`, one per song.

### tabula-emu
- **500 cues** (`/-show/showfile/cue/000` to `499`), as on the console, in
  place of 100: Mixing Station asks for all of them when it synchronizes,
  and its sync failed on `cue/100` and past (#2). `/add` fills the first
  free one of the 500, `/showdump` lists them, `/-action/gocue` and
  `/-show/prepos/current` go up to 499, and a `.shw` show loaded from the
  USB stick keeps its cues past the hundredth. Scenes and snippets stay at
  100.

### Docs
- The README and the site's front page point to the current release; the
  site says what is new in it. The README no longer says X32-Edit connects
  to the emulator (it has not been tried); the roadmap (`docs/PLAN.md`)
  lists what was done since v0.2.0.
- The README and the site's front page list tap tempo, the local replay
  with CUE and marks, and the FLAC compression of a session's tracks.

### Concert video (Claude Code skill)
- **`.claude/skills/concert-video`**: a show's sessions become one YouTube
  video, 2560×1072: the front-of-house stereo at −14 LUFS, chapters for
  the songs, the talk and the intermission (English or French, 10 s long
  at least), and the console drawn as it moved —
  strips with their mini EQ over the RTA of their tracks, muted strips
  greyed, a detail panel drawing the EQ (input spectrum, curve, spectrum
  after it), compressor or effect being changed, a chat telling each
  change (intent first, then the change), the progress with the chapters.
  Python scripts (`scripts/`), driven by a `project.json` per video; the
  setlist from the session's markers or setlist, a text file or a
  troubastack server; Whisper on the singers' mics when nothing gives the
  songs' times; a track inspector for strips that look wrong (bleed,
  routing, mutes). Settings of the computer in `.env` (not in git,
  `.env.example`). `scripts/demo/make_demo.sh` records a made-up show with
  tabula from the emulator and makes its video; the CI runs it
  (`concert-video` job). Docs: `docs/concert-video.md`.

## v0.3.0 — show safety, the mixing pages, a patch list

### tabula
- A **Patch list** page: a PDF of the inputs and outputs to give to the
  venue's sound engineer. Each channel prints with its name and colour, the
  stage box socket it comes from (`DL32 in 12`) and its phantom power; each
  stage box or XLR output prints with what it carries (`Matrix 3 ·
  RappelL`, *delay 29.2 ms*). A note per row (the mic, the stand), the rows
  to print, the title, the venue and a contact are kept by tabula
  (`patchlist.json` in the scenes folder; `GET`/`PUT /api/patchlist`). The
  PDF is written by the page itself, with nothing to install: A4 or
  Letter, *Generated by Tabula* across each page and at its foot. The site
  shows the demo band's, with the PDF to download.
- The Check page (#2) had lost its layout: a rule left open in the
  stylesheet by the setlist (#23) made every style after it match nothing.
  A test now fails on a rule left open.
- Starting a recording no longer holds tabula up while its audio starts
  (32 WAV files created, the recorder launched: longer on a slow disk):
  phones and pages keep their answers meanwhile, and the recording shows
  once it runs; a second Start meanwhile is refused at once (#12).
- A disk that hangs no longer freezes the live view (#11): every console
  change was written to the session before the pages and phones heard of
  it. The changes now wait in a queue for the disk; after 2 s the Record
  page says how many are waiting (`Record.waiting`), and only a disk taking
  nothing for minutes loses the next ones (counted, as a write error).
- Markers from any page, and a setlist (#23): while recording, **⚑** in
  the top bar of every engineer page (or the M key, anywhere but in a text
  field) adds a marker. With a setlist typed on the Record page, one song
  per line, one tap marks the next song with its name (*3. Song name*) and
  moves on; **▾** marks another song (one played out of order), goes back
  or skips one, or marks with a label of yours (*Break*). The setlist is
  kept next to the sessions (`setlist.json`: it survives a restart) and
  shared by the engineer's devices, which never mark the same song twice.
  A session keeps the setlist it was recorded with, and its details list
  each song with the time it was marked (*Replay from here*); the markers
  go to the Reaper, Audacity and CSV exports as before. `GET`/`PUT
  /api/setlist`, `POST /api/setlist/next`, `POST /api/record/mark` takes
  `{"next": true}` or `{"song": n}` and answers the marker added,
  `setlist` events.
- A pre-show **Check** page (#2): what would spoil the recording or the
  show, found before the doors open, each line green, amber, red or grey
  with what to do: the console and the link to it, the card's mode
  (`/-prefs/card/USBmode`) and sample rate (`/-prefs/clockrate`) against
  the audio settings, the audio device, the disk space for the show's
  length (and that the sessions folder can be written), mains or battery,
  what keeps the laptop awake and what closing the lid does (Linux, macOS),
  the console's USB stick for the backup, and whether phones reach tabula.
  Checked again every few seconds; the Record page sums it up above Start
  recording (`GET /api/check`).
- The audio is recorded without the console link (#5): with the audio
  tracks on, **Start recording** works with no console connected (the
  Wi-Fi down at the start), and `-record` starts the audio at once. The
  console joins the same session once it is connected and synced, with its
  snapshot of then, its changes from then on and a *console connected*
  marker; until then the Record page says *console: not connected yet*.
  Connecting or disconnecting does not end such a recording
  (`Record.no_console`, `Record.audio_on`, `meta.console_from`).
- Audio that recovers by itself mid-show, and a silence alarm (#4): when
  the audio stops in the middle of a recording (a USB cable knocked out,
  the console rebooted), tabula starts the recorder again by itself, as
  long as it takes, in the same session and files: silence stands for the
  gap, so the tracks stay in step with the console moves. A recorder that
  hangs (no audio for 5 s) is started again too. Meanwhile *REC ⚠ AUDIO
  LOST* and a red bar on every page; the session gets the markers *audio
  lost (why)* and *audio back after 4.2 s*, and its details list the gaps
  (`AudioInfo.gaps`, state `recovering`). Every track silent for 30 s
  while recording (below -80 dBFS: nothing sent to the card) is an alarm
  too, *REC ⚠ SILENT* (`AudioStatus.silent`).
- Disarming writes while a scene file loads no longer leaves the console
  with half a scene: the file is sent to its end, then writes disarm (the
  button says *Disarms after the load*; click again to keep them armed).
  `POST /api/arm` answers 202 meanwhile, and the file's progress says
  `disarm_after` (#13).
- One wrong click can be put back (#9):
  - before anything overwrites the console's settings (a scene file load, a
    replay, a recall of a scene, snippet, cue or preset, a file loaded from
    the USB stick, initialize, undo), tabula saves them as `Backup
    2026-10-27 21.14.05.scn` with the scene files; the Scene files tab lists
    the backups apart, to load one back. The newest 30 are kept, the same
    settings are not saved twice, and a backup that fails (a full disk) is
    told without stopping the load;
  - writes that can stop a show ask first, in the Browser and every generic
    editor: clock source and sample rate, network settings, the card's
    settings, initialize, undo, formatting the X-Live! card, locking or
    shutting down the console, recalls typed by hand.
- In-ear page: a swipe across the pans of a stereo mix scrolls the desk
  instead of moving them; a tap on a pan opens a wide slider to change it
  (dragged sideways with a mouse, as before) (#15).
- USB page: ◀◀ rewind and ▶▶ fast forward in the player (lit while the
  player winds; pressed again, it goes back to playing or to its pause;
  `POST /api/usb` ops `ff`, `rew`), and **Load…** for shows and AES50/DP48
  presets (`.mon`, kind `monitor`) too; the confirmation says what the file
  changes (the whole mix, the selected strip, the routing, the show…) (#28).
- Changes lost on the Wi-Fi are found again (#10): the console sends each
  change in one UDP packet, which a weak network can lose, and the GUI then
  showed an old value until the next sync. While connected, tabula reads
  the console back slowly (25 values a second: faders, mutes and sends about
  once a minute, the whole console in about 3 minutes); a value that
  differs is taken from the console, which is right (nothing is written to
  it), reaches every page and the recording with the origin `console, read
  back`, and is logged. A value tabula wrote after asking it back is not
  undone by the older answer.
  - The same requests measure the link: a weak one shows in the top bar
    next to the console's name (*12% lost*, *180 ms*), and the Connect page
    details it (round trip, requests unanswered, changes found again, the
    last one); `Status.console.link`.
  - A session being recorded gets the markers *console lost* and *console
    back*.
- Scenes page: scene safes and snippet filters, to check and choose what a
  recall changes before the show (#16). **What every scene recall keeps**
  lists the show's safes in words (*Input channels: Mute*, *Whole strips:
  Ch 12, L/R*) and ticks them, as the console's PARAM SAFE and CHAN SAFE
  pages (parts of the input channels, their sends to each mix bus, parts of
  the mix buses and of the console's settings, whole strips with their
  names, main levels); a scene's slot ticks its own safes (*keeps Preamps,
  Routing* next to its name); a snippet's slot ticks what it holds
  (*Fader & pan of Ch 9-12*), and so does **Save snippet**. The recall
  confirmations say what the safes keep, or what the snippet changes, and
  that a backup is saved first.
- Record page: **Take it home** in a session's details takes the whole
  session folder home in one go, without writing anything on the laptop's
  disk (#25): **⤓ Download as a zip** (made while it downloads), or copy it
  to a USB disk plugged into the laptop, its tracks as recorded (WAV) or in
  FLAC, lossless and about half the size (converted by ffmpeg on the way).
  The copy checks the disk has room first and says what it takes; it goes
  into `tabula/<session>` on the disk through a `(copying)` folder renamed
  once complete, shows its progress, can be cancelled, and leaves nothing
  when it does not complete (`GET /api/sessions/{name}/zip`, `GET
  /api/disks`, `POST /api/sessions/{name}/copy`, `GET /api/copy`, `POST
  /api/copy/stop`).
- Access links that survive a new IP address (#20): when the laptop's name
  answers on the network (`actarus.local`, from avahi, Bonjour or Windows),
  links and QR codes use it, so a venue that gives the laptop another IP
  address does not mean every musician scans again. tabula asks the network
  for the name first (multicast DNS, as phones do) and offers it only when
  the answer is one of its own addresses. **Links use the laptop's name**
  on the Access page switches back to the IP address, for a phone that
  cannot open `.local` names. `GET /api/access` gives `name_url`.
- Soundcheck helpers of M32-Edit and Mixing Station (#19):
  - **↶ Undo** in the top bar (Ctrl+Z, ⌘Z) takes back the engineer's last
    changes made from tabula, newest first: a fader dragged is one change,
    the last 50 are kept (`GET`/`POST /api/undo`, `undo` events). Recalls
    and loads are not undone there: their backups are;
  - **Copy to…** on the Channel page copies sections of a strip (preamp,
    delay, gate, dynamics, insert, EQ, sends, main) to other strips of its
    kind in one step, one change for Undo (`POST /api/strips/copy`);
  - Mixer: **+ Layer** makes banks of the strips you choose (kept by the
    browser), and **SPILL** on a DCA shows the strips it controls, then the
    DCA.
- Meters for the dynamics and the DCAs, and a meter bridge (#18): the
  Channel page's Gate and Dynamics sections start with the strip's level
  (a channel's input, with the threshold marked) and the gain reduction in
  dB; Mixer strips have a thin orange bar of the gain reduction of their
  gate and compressor beside their meter, and DCA strips a meter. The new
  **Meters** page (viewers too) shows every input, aux in, FX return, bus,
  matrix, main and DCA at once, with their gain reductions and a clip light
  that stays lit until cleared. The channels' gain reductions (`/meters/1`)
  and the DCAs (`/meters/5 0 0`) are asked for only while a page shows them.
- Virtual soundcheck (#26): a session recorded with its audio plays back
  through the console. Ticked in the session's details on the Record page,
  the replay also plays the tracks to the console's USB card, each on the
  channel it was recorded from, in step with the console moves, at 1×, so
  the show can be mixed again, or a soundcheck rehearsed, without the band.
  tabula can switch the console's inputs to the card for the time of it
  (routing PLAY, `/config/routing/routswitch`) and back as they were at the
  end or on Stop, and says which inputs the PLAY routing takes from the
  card. The tracks stream to a player matching the recorder (aplay, pacat,
  ffmpeg) read from the WAV files as they play, nothing written to the disk;
  *Play the tracks to* and *Command to play them* (only chosen on the
  machine running tabula) in the audio settings. Not during a recording.
  `POST /api/replay/start` takes `"audio"` and `"routing"`;
  `Record.replay_audio`.
- The GUI opens on the mixer when tabula is already connected to a console
  (it showed the Connect page until the first status came).
- Scribble strips show names of two words on two lines (`Guitare Elec`,
  `Vx Bastien`) instead of cutting them, on phones too.
- Channel page: the EQ comes right after the preamp, so its curve shows
  when the page opens, and the sections fill balanced columns without
  holes; the fields of the Main section use the card's whole width.
- Record page: click the audio tracks to record in a list that names them
  after what the console sends to its card (**All**, **Named**); the clicks
  write *Tracks to record* (`1-16,23-24`). `GET /api/audio` gives these
  `names`.
- Session details: what the session keeps of the console at the start,
  with a download of its scene file for M32-Edit (export `scene`), and
  **Delete this session…** (`DELETE /api/sessions/{name}`), which says what
  it removes and asks first; not while it is recorded or replayed.

- Audio that fails can no longer go unnoticed (it did at a show: the
  device saved during tests was the laptop's own card, and the show was
  recorded without its audio):
  - **Start recording** asks what to do with the audio settings changed on
    the page and not saved (a device picked in Find devices but not saved
    was ignored): save them, discard them or cancel, listing what changed;
    it answers once the audio runs or has failed;
  - saving refuses more channels than the card has (`POST
    /api/audio/config` → 400), said at once under *Channels of the device*;
    Find devices tells the channels of the laptop's own card too (`arecord
    --dump-hw-params`, an instant, nothing recorded), `min_channels` for a
    range;
  - when the audio fails, *REC ⚠ NO AUDIO* in the top bar, a red bar on
    every page (amber for warnings), and on the Record page the error with
    a hint for the usual recorder errors (*Channels count non available*,
    *Device or resource busy*, a card not there) and what to do;
  - before recording, the Record page says when the device is not
    connected, is not the console's card or delivers another number of
    channels, with a button to record from the console's card
    (`GET /api/audio` → `check`); the same shows as a warning while
    recording;
  - **Start the audio** starts the audio of a recording again once the
    device is fixed, in the same session, when nothing was recorded yet
    (`POST /api/audio/restart`); **Test the input** works meanwhile;
  - the session list says *audio failed* for a session whose audio
    recorded nothing.
- Scene files: a **Scene files** tab on the Scenes page keeps `.scn` files
  in a folder of the machine running tabula (`-scenes`, default `scenes`):
  open one from the browser's computer, **Load** it into the console (every
  parameter, line by line as M32-Edit's PC → Mixer, with a progress bar and
  the lines the console does not know skipped and listed), save the
  console's settings as one, download, delete (`/api/scenefiles`, event
  `scenefile`).
- A **USB** page: the console's USB stick and player, as on its USB recorder
  screen: browse the folders, play a WAV file, pause, stop, previous and
  next, folder mode, load a scene from the stick (`/api/usb`). The stick's
  entries (up to 999) are only read when browsed.
- tabula renews its `/xremote` registration every 6 s instead of every 10 s,
  right when the console's lease ends: changes made at that moment were
  lost.
- ffmpeg is found next to tabula's own program too (`ffmpeg.exe` next to
  `tabula.exe`), and a missing recorder says how to install it; the download
  page says where to get ffmpeg for macOS and Windows.
- A **Patchbay** on the Routing page (its first view): every path a signal
  takes, drawn in seven columns in the order it goes through them, from the
  sockets it comes in by (the stage box inputs with their gain and 48 V, the
  card, the USB player) through the channels, buses, main mix, matrices and
  outputs 1-16 to the sockets it goes out by (the stage box outputs, the
  card tracks, marked when tabula records them); an effect's return loops
  back under the columns into its FX return.
  Pointing at anything lights its paths up; a tap spells them out (where it
  comes from, where it goes, with each send's tap and level) and finds any
  name or socket. Checks under the title: inputs taken from the playback
  routing, local inputs a model does not have, recorded card tracks that
  carry nothing, 48 V on an input that feeds nothing, a mix that goes
  nowhere.
- A console that does not answer when tabula connects (the laptop started
  before the console or its Wi-Fi) is asked again every few seconds instead
  of once: with `-record`, the show was not recorded at all. Connecting to
  another address replaces a connection being made.
- Disconnecting, or connecting to another console, during a recording no
  longer freezes tabula for the seconds its files take to finish: they are
  finished in the background, and the next recording waits for them.
- **Start recording** during **Test the input** waits for the test to end:
  the recording found the card busy and went on without its audio.
- A full disk (or a disk pulled out) while recording is said on the Record
  page and logged: the console's changes failed to be written without a
  word. A session with a damaged line in its change log keeps the changes
  after it (they were dropped), and the lines skipped are logged as an
  error and listed (`damaged`).
- The event stream sends a `ping` event every 5 s, so the GUI can tell a
  stream that went silent; a browser too slow to take the events is told to
  load the state again once it catches up (it stayed out of date).
- On a weak network (a code review found these): a red *Connection lost —
  reconnecting…* bar on every page, the phones' included, with the meters
  blanked instead of frozen; a stream gone silent without breaking is
  reopened after 15 s; requests give up after 10 s (longer for those that
  wait on purpose); a change refused late goes back to the console's value
  (it stayed on screen as if the console had it); a reload that fails is
  tried again, and no longer drops the changes received meanwhile nor
  blanks a fader being moved.
- Phones: **Keep the screen on** held only while Options was open; a
  musician whose bus got linked was locked out until a reload; a stereo
  in-ear mix's **My volume** and mute moved one ear when the console does
  not link bus faders; the ★ pins could move to another bus.
- **Stop recording** asks first, as do **Disconnect** and every connect
  button while a recording runs; holding M adds one marker; the USB
  page's ■ Stop asks while the console records to its stick; the Connect
  buttons stay usable while a console is being asked again.
- Phantom power asks on the Browser page too, and its dialog does what it
  says even if phantom changed meanwhile; an open graphic EQ no longer
  keeps taking the console's RTA source back; **Start recording** no
  longer asks to save audio settings that did not change; a library form
  no longer carries over from scenes to snippets; the session details say
  how many console changes are missing when lines of its log are damaged;
  mute and pan buttons are named for screen readers; the Channel page no
  longer redraws its EQ editors with every RTA frame.
- **Backup on the console's USB stick** (Record page): with it on, Start
  recording also starts the console's own recorder, a stereo WAV file of
  the main mix made by the console alone, which goes on if the laptop
  fails; Stop recording stops it. It is not started over music playing
  from the stick, a recording started on the console is left alone, and
  the page shows the file, the time and the console's dropouts, or why
  there is no backup; the session keeps the file name (`usb_backup`).
  `POST /api/record/usb`. Untested on the real M32.
- Solo, mute groups, talkback and the oscillator, reachable before only in
  the Browser: SOLO on every strip of the Mixer and **Clear solo**, the six
  mute groups next to the banks, and a hatched MUTE on strips that a mute
  group or a muted DCA silences. A new **Monitor** page: what is soloed,
  the solo modes (exclusive, PFL/AFL…), the monitor's level, source, dim
  and mono, TALK A and B (held, or latched) with their destinations, and
  the oscillator, which asks before sending its tone (to the PA, when it
  goes to the main mix).
- The Access page says whose page is open now (*Online*, with the
  device's address) or when each link was last seen, and how many links
  are online; an `online` event keeps it current. A phone gone off the
  Wi-Fi shows offline within half a minute on Linux: the GUI's connections
  close after 20 s of unanswered data, not the quarter of an hour TCP
  waits.
- A name holding double quotes (`Vox "Lead"`) no longer breaks the scene
  files tabula writes and reads (sessions, scene files): node text has no
  escape for it, so it is written with an apostrophe.
- Channel page: drag the EQ bands on the curve (sideways for the
  frequency, up and down for the gain; the wheel or Page Up/Down for the
  Q; the arrow keys), and the preamp low cut by its **LC** handle. The
  selected band is named with its values on the curve and highlighted
  below; on a phone the drawing is taller and a touch on a handle drags it
  instead of scrolling. The slope of a low cut now runs out of the drawing
  instead of lying flat along its bottom edge, as if it stopped at -18 dB.
- tabula's log goes to `tabula.log` in the sessions directory too, not only
  to the terminal, which is often gone after a show (appended; over 10 MB
  it starts again, the previous one kept as `tabula.log.1`). `-log file`
  puts it elsewhere, `-log none` keeps the terminal only. Its first line
  has the version and the command line, its last *tabula stopped*.
- The GUI says which tabula runs: the Connect page has a **This tabula**
  card (version, running since, where the log, sessions, scene files and
  access links are; `GET /api/about`), the **tabula** logo's tooltip has the
  version (`version` in the status), and a page left open while tabula was
  updated asks to be reloaded. A build from a git clone names its commit
  (`tabula -version`: `dev 9f91019`), for tabula-emu too.
- Tests: every page of the GUI is rendered from what tabula serves for the
  demo show on an emulated console (every strip on the Channel page, every
  FX slot and in-ear mix, a musician's phone, a viewer): a page that throws,
  shows NaN or undefined, or makes React warn fails the tests. tabula's
  start-up is tested too (its flags, the log file, `-reset-password`, and
  `-console -record` against an emulator, stopped as by Ctrl-C), and the Go
  tests run on macOS and Windows as well as Linux.
- On ARM (Apple silicon Macs, a Raspberry Pi, linux/arm64), levels lying
  exactly between two tenths of a dB were written one tenth off in scene
  files and node text (`-0.2` where the console writes `-0.3`): Go may fuse
  a multiply and an add there, which rounds differently. The tests on
  macOS found it; the arithmetic now rounds as on the console everywhere.
- Stopping a recording and starting another within the same second failed
  (*already holds a session*): the second one is named `…-2`. A console
  change arriving while a recording starts no longer races with the
  writing of its `meta.json`.

### tabula-emu
- `/batchsubscribe` takes a parameter as well as a meter: X32-Mix showed
  grey faders it could not move, since the emulator refused how it asks for
  them. `/batchsubscribe ,ssiii <alias> /mix/fader 0 31 <tf>` sends the
  faders of strips 0 to 31, numbered as the selected strip (0 is ch 01, 32
  aux 1, 40 FX return 1, 48 bus 1, 64 matrix 1, 70 LR, 71 M/C), in the same
  blob as `/formatsubscribe`; the document's example (`/mfm_a /mix/on 0 63
  8`, the 64 mutes) comes back in its 276 bytes. Reported and first fixed
  by @mbachurin (pull request #1 on GitHub).
- A DCA's fader scales the level of its channels and its mute silences
  them (they did not act on the meters); a DCA's meter is the loudest of
  its channels after their faders, a guess (#18).
- Scene recalls honour the safes (the scene's own, the show's parameter
  and channel safes, safe main levels), a parameter at a time: a muted
  channel stays muted while its fader is recalled, a safe channel keeps
  its headamp. A snippet holds what its filters select when it is saved,
  one parameter per line as in a .snp file, and a recall applies what they
  still select. `-library` keeps the safes and filters in the files' first
  line (`%000000110`, `64 3840 0 0`), written again when a client changes
  them; a scene saved again keeps the safes of its slot (#16). Scenes and
  snippets loaded from the emulated USB stick still apply whole.
- The emulated USB stick (`-usb`) winds its player: fast forward and rewind
  (`/-stat/tape/state` 5 and 6, 10 s a second, a guess) until play, pause or
  stop; wound to the end, the file ends as when played to its end, rewound
  to its start, the player stops. They were logged as unhandled (#28).
- It loads channel, effect, routing and AES50/DP48 presets (`.chn`, `.efx`,
  `.rou`, `.mon`, as M32-Edit writes them): a channel preset to the strip
  selected on the console, an effect preset to the slot shown on its
  Effects screen (both guesses); and shows (`.shw`), with the scenes and
  snippets saved next to them as M32-Edit names them (`Gig.001.scn`). A
  scene listed without its file is listed empty and logged. Preference
  files (`.prf`) stay refused: their format is not known.
- On ARM, levels on a tie between two tenths of a dB no longer read one
  tenth off (`-0.2` for `-0.3`) in node text and saved scenes. The list of
  clients on the debug page keeps a stable order.
- Recording to the USB stick: `/-stat/tape/state` 4 records and 3 pauses
  the recording; the file is named after the time
  (`/R_20261026-203512.wav`) and its time counts, but nothing is written.
- Exclusive solo (`/config/solo/exclusive`): a solo switched on turns the
  others off.
- A name holding double quotes no longer drops its node from undo, the
  library and saved scenes: node text writes the quote as an apostrophe
  and reads a console's raw quotes. A backslash in a scene name or note is
  no longer doubled.
- The debug page says when a subscription expires (`in 8s`), not `-8s ago`.
- A USB stick in the console: `-usb dir` makes a folder stand for it,
  browsed and played as with Maillot's `X32USB`: the `/-usb/dir` listing
  (entries 001… with `[..]` and `[folders]`), `/-action/recselect` enters
  folders, plays WAV files and loads `.scn`/`.snp` files, `/-stat/tape`
  state, file and elapsed/remaining time pushed every second, pause, resume
  and stop, `/-action/playtrack` previous/next, folder mode
  (`/config/tape/autoplay`) and unmounting. No sound, and no recording to
  the stick (logged as unhandled). `testdata/usb` is a small demo stick.
- Hardened against bad packets (a code review found them): one
  `/formatsubscribe` with a huge number range hung the emulator and ran it
  out of memory (ranges are now limited to 1000 numbers, 1024 parameters);
  a crafted blob crashed the OSC decoder on 32-bit builds (linux/arm), the
  tabula client's discovery included; string arguments past the end of a
  packet read as thousands of empty ones. Traffic entries and unhandled
  requests are kept to 512 bytes, unhandled kinds to 1000, a client to 64
  subscriptions, and clients idle for a minute (without subscription or
  `/xremote`) are forgotten.
- `/` text with a line feed inside (or another control character) is
  refused: it added lines to the scene files written later. Effect
  parameter text kept verbatim no longer outlives a change of one of its
  parameters.
- `/renew meters/5` (the document's own example) and `/unsubscribe
  /meters/6` find their meter subscriptions again: those meters stopped
  after 10 s.
- Sends from the FX returns to the buses reach the bus meters (a reverb in
  an in-ear bus).
- Frequencies at the top of their range read `20k00`, not `19k99`.
- Meter subscriptions served together share one computation of the mix: a
  quarter of a core with M32-Edit's subscriptions before.

### Docs
- Screenshots of tabula (mixer, channel, phone) and of the emulator's
  debug page in the README and on the site; on the site, click a
  screenshot to see it full size.
- Every screenshot is taken from `testdata/scenes/demo.scn`, a show with
  the same lineup as the real one and made-up performer names, which the
  quick start and `make dev` now load too.
- The tests use only scenes with made-up names: `demo.scn`, `vocals.scn`
  and `vocals-live.scn` (real shows, renamed); the real scenes left the
  repository. The docs say how to put your own scenes in the emulator's
  library (`-library var/library`, files `scene-NN.scn`).

## v0.2.0 — access for the band, audio recording

### tabula
- Replays can run at 3× (besides 0.5×, 1×, 2×, 4× and 8×); docs/recording.md
  explains how a session keeps the time of each change and how a replay
  follows it without drifting (tested to within a millisecond).
- The Record page says what a session keeps: the console (its settings and
  every change, not the sound) always, the audio only when Audio tracks is
  on; the session list shows which sessions have audio, and replays say
  they move the console and play no sound.
- Security: requests that change something are refused when they come from
  a page of another site (a page open in a browser of the laptop could
  otherwise use tabula as the engineer, and set a custom recorder command),
  and tabula answers only to IP addresses, localhost and the machine's name
  (`-allowed-hosts` adds others), against DNS rebinding.
- The musicians' in-ear page is a desk of tall vertical faders with meters,
  one per source with its name and colour, the musician's own volume fixed
  on the right, and an overview bar at the bottom to slide through the
  sources without touching a fader. Linked channels are one fader.
- The Browser page is a tree of the OSC paths (`ch` → `01` → `eq` → `1`)
  instead of one long list per section, with the strip names, the current
  values on every row and subtree counts; a filter opens the tree down to
  its matches.
- An optional engineer password, set on the Access page: then every
  browser signs in to be the engineer, the machine running tabula included
  (without one, anyone at that machine, or every device behind a reverse
  proxy on it, has full control). Signed-in devices are listed and can be
  signed out; changing the password signs out the others; wrong passwords
  are slowed down; it is kept as a PBKDF2 hash; `tabula -reset-password`
  removes it. Musician and viewer links work as before.
- Access for the band: the engineer makes access links (with QR codes) on a
  new Access page. A musician's link opens their in-ear mix only, on a page
  made for phones: their bus volume and mute, a send slider per source,
  pins, stereo pan for linked buses. Viewer links see everything read-only.
  The machine running tabula stays the engineer; other devices without a
  link see nothing (`-guest` changes that). The server checks every write,
  musicians change their mix without arming, and deleting a link ends it
  at once. See [access](docs/access.md).
- Changes are recorded with who made them through a link (`web Theo`).
- Records the audio of the console's USB card with each session, in the
  same program, so the tracks line up with the console moves: one WAV file
  per track (24-bit by default), named after what feeds it on the console
  (`01 Hang.wav`), in the session's `audio/` folder. Choose the device, the
  tracks (`1-16`) and the format on the Record page, test the input with
  its levels, and watch the capture, the free space and the time left
  while recording; or use `-audio-device`, `-audio-tracks`… with `-record`.
  The files stay readable if the program dies, become RF64 past 4 GiB, and
  the audio stops cleanly before the disk is full; a failing capture never
  stops the session. The time of the first sample and the clock drift are
  measured and kept in `meta.json`. Records through arecord, parecord or
  ffmpeg (no driver, no build option). See [recording](docs/recording.md).
- Sessions export as a Reaper project (tracks at their place, markers), an
  Audacity label track and a CSV of every change and marker; a recording
  with audio leaves the project and the labels in its folder.
- Channel page: the headamp feeding a channel or aux input — which input it
  is (`AES50 A 12`), its gain and its phantom power (switched after a
  confirmation) — and the physical input next to the channel source.
- New Routing page: the input routing and patch (each input with its headamp
  and the channels using it), the outputs 1-16 with their sources and where
  each one goes, and channel by channel what AES50 A and B (a DL32's outputs),
  the card, P16, aux, AES/EBU and the local outputs carry, with the names of
  the strips. Edited with the console's routing blocks.
- New FX page: the 8 effect slots with the effect loaded in each and where
  it is used (the bus feeding FX 1-4 and their returns, the strips each slot
  is inserted on), and an editor per slot generated from the effect's
  parameters; loading another effect asks for a confirmation. Graphic EQs
  (GEQ, GEQ2, TEQ, TEQ2) get 31 band faders and a master, side A or B, with
  the RTA (`/meters/15`) behind the bands; the RTA source is pointed at the
  EQ only when writes are armed.
- The Channel page draws the RTA behind the EQ curve when the RTA listens to
  that strip, and can point it there (before or after the EQ).
- New Scenes page: the console's scenes, snippets and channel, effect,
  routing and AES50 presets; recall after a confirmation, save (asking
  before replacing), rename, copy, delete; channel presets load onto a strip
  with a choice of sections, effect presets into an FX slot. New API
  `POST /api/library`, which reads back what each command changed;
  `console.Client` gained `Library` and `Refresh`.
- Mixer: linked pairs of channels, aux inputs, FX returns, buses and
  matrices show as one stereo strip (both meters, one fader and mute, written
  to the odd strip, which the console mirrors) when their faders and mutes
  are linked. The Channel page says which strip a strip is linked with.
- The GUI asks for extra meter groups (the RTA) only while a page shows
  them, reopening its event stream without a gap.
- New page describing [every page of the GUI](docs/gui.md).

### tabula-emu
- Accepts node text ending with a line feed, as M32-Edit sends it when
  writing a scene to the console ("PC -> Mixer").
- The RTA (`/meters/15`) analyses the source chosen with `/-action/setrtasrc`
  (now mirrored in `/-stat/rtasource`): a channel, bus, matrix or main before
  or after its EQ, or the input of a graphic EQ. The low cut, the EQ and the
  graphic EQ bands shape it, so the RTA behind M32-Edit's EQ and GEQ pages
  follows the edits. It used to show the mains only, too low to be drawn.
- Linked strips are kept in step as on the console: a change on one strip of
  a linked pair (channels, aux inputs, FX returns, buses, matrices) is
  applied to the other and pushed to every client; linking a pair copies
  the odd strip to the even one; `/config/linkcfg` chooses what follows
  (headamp and delay, EQ, dynamics, fader and mute). Name, icon, source,
  pans, key sources and insert selection never follow. M32-Edit relies on
  the console for this when connected.
- New page: [how the emulator simulates the console](docs/emulator.md).
- `/-prefs/rta` fields 11-14 have their real names (`rtaoneq`, `rtaongeq`,
  `range`, `gain30`) and RTA sources go up to 195 (98 sources, before or
  after the EQ).

### Downloads
- A `latest` release is rebuilt from `main` after every change that passes
  CI, with archive names that never change
  (`releases/download/latest/tabula-linux-amd64.tar.gz`…), linked from the
  site's download section. `make dist` builds the same archives locally.

## v0.1.0 — first pre-release

### tabula-emu, the console emulator
- Speaks the X32/M32 OSC protocol on UDP 10023 (IPv4, so editors find it by
  broadcast): `/info`, `/xinfo`, `/status`, get/set of every parameter,
  node sets with multiple type tags, `/node`, `/` (echoed), `/xremote`.
- Every parameter of a scene file, plus preferences and status (`/-prefs`,
  `/-stat`, `/-show`, `/-libs`, `/-usb`, `/-urec`, `/-action`, `/-undo`,
  `/-insert`, `/-ha`): about 3240 nodes and 12800 parameters. Real scenes
  round-trip byte for byte, also through Maillot's `X32GetScene`.
- Effect parameters follow the effect loaded in each slot; all 61 effects are
  modelled (ranges, formats and defaults as in M32-Edit).
- Meters (`/meters/0…16`) with synthetic levels that follow the mix, and
  `/subscribe`, `/formatsubscribe`, `/batchsubscribe`, `/renew`, `/unsubscribe`.
- Scene, snippet and preset library (`/save`, `/load`, `/copy`, `/delete`,
  `/rename`, `/add`, `/showdump`), optionally kept in a directory; M32-Edit's
  factory presets can be imported.
- Actions (go scene/snippet/cue, clear solo, undo) and computed status.
- Read-only debug page: state, clients, subscriptions, traffic, and every
  request not handled (also as a JSON lines file).

### tabula, the client
- Connects to a console or the emulator, mirrors its full state, follows
  changes, survives a console reboot; writes refused until armed.
- Web GUI embedded in the binary (React): Mixer with meters, Channel (with
  an EQ curve), Browser for every parameter, Record (sessions, markers,
  replay), Connect; usable on a laptop or a phone.
- HTTP API with a live event stream (changes, status, meters), see
  `docs/API.md`.
- Records shows (snapshot that opens in M32-Edit + every change with its
  time + markers) and replays them with seek and speed; `-record` for
  unattended recording.
