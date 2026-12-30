---
title: The tabula GUI
---

# The tabula GUI

`tabula` serves its GUI on its HTTP port (<http://localhost:8033> by
default; start it with `-http :8033` to reach it from a phone or a tablet).
Every page works on a phone as well as on a laptop. Any number of browsers
can be open at once: they share the one console connection, and a change
made in one shows in the others.

**Read-only until armed.** Controls are greyed out until you arm writes
(top right), after a confirmation. On a real console nothing moves by
accident. Disarm to go back to read-only.

**Undo.** **↶ Undo** (top bar, next to the arm button; Ctrl+Z or ⌘Z outside
a text field) takes back the engineer's last change made from tabula: a
fader, a field, a strip copied to others; its tooltip says which (*/ch/12/mix/fader
(was -10.0)*). A fader dragged is one change; the last 50 are kept, until
tabula connects again. It undoes only what tabula changed: not a move on
the console's surface, a musician's change of their mix, a recall or a
scene file load (those have their [backups](#scene-files)). A change whose
value someone else has changed since is not undone, so that theirs stays:
Undo says so and goes on to the change before it.

**Redo.** **↷ Redo**, next to it (Ctrl+Shift+Z or ⌘⇧Z, or Ctrl+Y), does the
last undone change again; its tooltip says where it goes (*/ch/12/mix/fader
(to -3.0)*). Undo then takes it back once more. A new change made from
tabula leaves nothing to redo. The same rule holds: a change whose value
someone else has changed since the Undo is not done again, and Redo says so.

**On a weak network.** When the page loses `tabula` (Wi-Fi gone, laptop
asleep), a red bar says *Connection lost — reconnecting…* on every page and
the meters go blank rather than freeze; the page reconnects by itself and
loads the console again. A connection that went silent without breaking
(a phone changing access point) is noticed within 15 s. A change that
`tabula` refuses or does not answer within a few seconds goes back to the
console's value, with a message: what a control shows is what the console
has.

**Changes lost on the Wi-Fi.** The console tells tabula of each change in
one UDP packet, which a weak Wi-Fi can lose: the page would then show an
old value. So tabula reads the console back, slowly and all the time it is
connected (25 values a second: the faders, mutes and sends about once a
minute, the whole console in about 3 minutes). A value that differs is
taken from the console, which is right (nothing is written to it): it
reaches every page, the recording, and the log (*read back: the console
has another value*). The same requests measure the link: when it is weak,
the console's name in the top bar is followed by what goes wrong
(*12% lost*, *180 ms*), and the Connect page details it.

**Who sees what.** The machine running `tabula` is the engineer and sees
every page (once signed in, when an engineer password is set). Other
devices get a role from the engineer's QR code: viewers see the Mixer, Channel,
Meters and Browser pages read-only; musicians only get their in-ear mix.
Monitor, Routing, Patch list, FX, Scenes, USB, In-ears, Check, Record, CUE,
Access and Connect are engineer pages. See [access](access.md).

## The menu

The pages used while a show runs are in the bar, one tap away: Mixer,
Channel, Meters, Monitor, In-ears, FX, Scenes, Record and CUE (two rows on
a phone, nothing to scroll). The others are under **More**, by moment:
Connect, Access, Routing, Patch list, Soundcheck and Check before the show;
USB and Browser after it, or when needed. On one of those pages, its name
takes the place of *More*. Viewers have their four pages in the bar.

![The More menu, on a phone](img/gui-menu-phone.png)

**What a device downloads.** A musician's phone gets their mix only, not the
console's pages. The engineer's page comes with the pages of the show; Routing,
Patch list, Access, Soundcheck and Browser follow in the background within
seconds. From then on every page opens without the network, also after
tabula was updated or while the Wi-Fi is down. If one is opened before it
came, the page says so and keeps trying.

## Mixer

Banks of strips, as on the console: inputs 1-16 and 17-32, aux inputs and
FX returns, buses, matrices and mains, DCAs. Each strip has its scribble
strip (name and colour), meter, fader, solo, mute and pan. Next to the
meter of a channel, bus, matrix or main, a thin orange bar growing down
from the top is the gain reduction of its gate and compressor together; a
DCA's meter is the one the console sends for it. Tap a scribble
strip to select it for the Channel page. Names of two words take two lines
(`Guitare Elec`), so the 12 characters the console allows show in full.

Next to the banks, the console's six **mute groups** (red when on) and
**Clear solo**, which says how many strips are soloed. A strip that a mute
group or a muted DCA silences, though its own mute is off, shows a hatched
MUTE: its tooltip says what silences it (*mute group 2*, *DCA 3*). SOLO
works as on the console: what is soloed goes to the monitor and the
headphones only (the [Monitor](#monitor) page sets how).

![Inputs 1-16 of a show: Ch 01 and 05 soloed, Ch 02 muted, mute group 2
on (Ch 03-04), DCA 3 muted (Ch 07, the vocals)](img/mixer.png)

On a phone, the banks scroll sideways:

![The mixer on a phone](img/mixer-phone.png)

On a phone on its side, the mixer fits the height without scrolling down:
SOLO and MUTE sit beside each fader, and all the pages are under **More**, the
name of the current one next to it. On a screen lower than 340 pixels, the
pans are only on the Channel page.

**Your own layers.** **+ Layer** makes a bank of the strips you choose,
whatever their kind (the singers' channels and their in-ear buses, the
drums…), named as you like; it shows after the console's banks, its strips
in the console's order. **Edit layer** changes or deletes it. Layers are
kept by the browser (each device has its own).

**DCA spill.** **SPILL** on a DCA strip (DCAs bank) shows the strips that
DCA controls, then the DCA itself, as the console's spill does: a strip
moved in or out of the DCA (its *DCA* groups, on the Channel page or the
console) comes or goes at once. **Close the spill** goes back to the DCAs.

![The spill of DCA 1: the five percussion channels it controls, then the
DCA](img/gui-spill.png)

**Linked pairs** (`/config/chlink`, `auxlink`, `fxlink`, `buslink`,
`mtxlink`) show as one stereo strip, `Mtx 1-2` or `FX 1`, with the meters of
both sides, when their faders and mutes follow each other (the link option
`/config/linkcfg/fdrmute`). Its fader and mute write to the odd strip, and
the console moves the even one with it, as it does for a linked pair on
its surface; pans stay per strip, on the Channel page. With the fader and
mute option off, the two strips stay separate. The Channel page of a linked
strip says which strip it is linked with.

![Matrices 1-2 and 3-4 linked: one stereo strip each](img/gui-linked.png)

## Channel

Everything about one strip: configuration, preamp and delay, the EQ with
its response curve, gate, dynamics, insert, main mix, sends with the bus
names, DCA and mute groups, automix. Only the sections the strip has are
shown. The EQ comes right after the preamp, so its curve is on screen when
the page opens; the other sections fill balanced columns.

![A vocal channel: the EQ with the RTA after the EQ behind its curve, band 3 selected](img/channel.png)

**Copy to…** (next to the strip's name, armed writes) copies sections of
the strip to other strips of its kind in one step, as the console's copy
does: tick what (preamp, delay, gate, dynamics, insert, EQ, sends, main:
gate, dynamics and EQ by default; the preamp without the headamp's gain and
48 V, which belong to the input) and to which strips (**All**, or by name).
The copy is one change for **↶ Undo**. Channels copy to channels, buses to
buses…; L/R, M/C and the DCAs are not copied.

**EQ curve.** Each band has a numbered handle on the curve: drag it
sideways for its frequency, up and down for its gain (the cuts and the
crossover types have no gain: they only move sideways). A drag is relative,
so touching a handle a little off never makes the band jump; Shift drags
finely. The handle selected is filled, its band's fields below are
highlighted, and its values are written at the top left of the curve; the
mouse wheel over it, or Page Up/Down, changes its Q (Q is in the band's
fields too, for a phone). A focused handle also moves with the arrow keys
(Shift: by the smallest step). When the preamp low cut is on, the **LC**
handle moves its frequency. A gain band's handle sits at its frequency and
gain; the others sit on the curve. The curve shows ±18 dB: what goes
further, such as the slope of a low cut, runs out of the drawing. On a
phone the drawing is taller, so the handles stay big enough to drag, and a
touch on a handle drags it instead of scrolling the page. Writes must be
armed (or the in-ear access must cover the strip).

**RTA.** When the console's RTA listens to the strip, its spectrum is
drawn behind the EQ curve. Two buttons under the curve point the RTA at this
strip, before or after its EQ (writes must be armed: it changes the console's
RTA source, `/-action/setrtasrc`).

**Gate and dynamics meters.** The Gate and Dynamics sections start with
two bars: the strip's level (for a channel, its input, what the gate and
the compressor see, with the threshold marked) and the gain reduction,
growing from the right, with its value in dB. They help set a threshold
and a ratio while the band plays.

**Headamp.** For a channel (or an aux input) fed by a preamp, the Preamp
section starts with that preamp: which input it is (`AES50 A 12`: input 12
of the stage box on AES50 A), its gain and its +48 V phantom power. The
console tells which headamp feeds each channel (`/-ha/NN/index`), following
the channel's source and the input routing; the gain and phantom are
`/headamp/NNN/gain` and `phantom`. Switching phantom power asks for a
confirmation, as it pops through the PA (on the Browser page too); the
dialog does what it says even if phantom changed meanwhile elsewhere. When the input has no preamp
(card, user input, a bus…), the section says where it comes from instead.
The Source row of the Config section also shows the physical input
(`In 12 · AES50 A 12`).

![The Preamp section of a bass DI: AES50 A 7, gain, phantom on](img/gui-headamp.png)

## Meters

The meter bridge: every level at once, as the console meters it (dBFS from
−60 to 0, with a peak hold), grouped as on the console: inputs, aux inputs,
FX returns, mix buses, matrices, main L/R and M/C, DCAs, each with its
number and its name in its colour. A strip with a gate or a compressor has
the orange bar of its gain reduction beside its meter. A red light above a
meter stays lit once it has clipped (from −0.5 dBFS), to spot a channel
that clipped while you looked elsewhere; **Clear the clip lights** puts
them out. On a phone, each group scrolls sideways. Viewers see it too.

![The meter bridge of a show](img/gui-meters.png)

The meters the page needs are asked for while it is open only: the
channels' gain reductions (`/meters/1`) and the DCAs (`/meters/5`) come on
top of the levels every page gets, so a phone on the Wi-Fi is not sent
them for nothing.

## Monitor

What the console's monitor and headphone outputs play, and the talkback
and the oscillator:

- **Solo**: the strips soloed, each a button that unsolos it, and **Clear
  solo**; *Exclusive* (one solo at a time), *Solo follows select*, *Select
  follows solo*, and PFL or AFL for inputs, buses and DCAs.
- **Monitor**: level, source (`LR`, `LR+C`, `LRPFL`, `LRAFL`, `AUX56`,
  `AUX78`), source trim, mono, dim and by how much, dim PFL, mute, delay.
- **Talkback** A and B: **TALK A** talks while held, as on the console
  (with *Latch* on, a press turns it on and the next one off); its level,
  whether it dims the monitor, and who it talks to (buses 1-16, LR, M/C).
- **Oscillator**: where the tone goes (a bus, L, R, L+R, M/C, a matrix),
  sine, pink or white noise, its level and two frequencies. **Start the
  tone…** says what goes where and asks first: sent to the main mix, the
  audience hears it. While it runs, the card says so.

![The Monitor page](img/gui-monitor.png)

## Routing

Where the signals come from and where they go, in seven views.

### Patchbay

Every path a signal takes through the console, drawn in seven columns in
the order the signal goes through them:

- **Inputs**: the sockets a signal comes in by: the stage box inputs on
  AES50 A and B (`A 12`, with the gain of its preamp and `48V` when phantom
  power is on), the card's playback channels, the USB stick's player, the
  console's own inputs on the models that have them;
- **Channels**: the channels, aux inputs and FX returns fed by them;
- **Buses**, **Main** (LR and M/C) and **Matrices**, each fed by the columns
  before it;
- **Outputs**: the outputs 1-16 (with their delay), the aux, P16, AES/EBU and
  2-track outputs;
- **Goes out on**: the sockets a signal goes out by: the stage box outputs
  (`A 3 … out 3`), the card tracks a computer records (`REC` on those tabula
  records with the sessions) and the console's XLR outputs, each with what
  it carries.

A signal comes into a box on its left and leaves it on its right. The lines
are the routing (patches), the sends and assigns to the mixes (thinner;
only sends above −∞), a bus feeding an effect that comes back on its FX
return (dashed: the loop leaves the bus, runs under the columns and comes
up into the FX return), and the lines from a muted strip (dotted). Only
what is on a path shows: **Show unused** shows every socket and strip, and
AES50 channels 17-48 (a stage box plays channels 1-16 on its outputs).
The chips above choose the output ports shown; AES50 B shows by itself
when a stage box is there. A dot on a strip lights green while it has a
signal.

Point at anything (or tap it) to light up its paths, from the sockets
feeding it to the sockets it reaches; **Find** lights up the names and
sockets matching (`Theo`, `A 12`, `Track 17`). A tap opens the paths
spelled out at the bottom: where it comes from and where it goes, each step
with the send's tap and level (`PRE 0.0`) or the output's delay, a chip per
socket or strip to follow; Esc or ✕ closes it.

![The patchbay: stage box inputs, channels, mixes, outputs, stage box outputs and card tracks](img/gui-patchbay.png)

![The paths of a vocal channel: from A 12, to LR, the matrices, the delayed outputs 13-14, the stage box outputs and the card tracks](img/gui-patchbay-path.png)

**Checks** under the title name what looks wrong:

- the console's inputs come from the playback routing (PLAY): the channels
  hear the card, not the stage;
- local inputs are routed on a model without them (an M32C has none);
- a card track recorded with the sessions carries nothing (an output
  without a source);
- phantom power is on for an input that feeds nothing;
- a bus or a matrix gets a signal but goes nowhere.

A check names a socket or a strip: click it to show its paths.

### The other views

- **Inputs**: the input routing of the 32 console inputs and the aux inputs,
  in blocks of 8, for live (REC) and playback (PLAY), with the console's
  REC/PLAY switch; then the input patch: for each input, where it comes from
  (`AES50 A 12`), its headamp gain and phantom, and the channels using it
  (`Ch 12 Vx Theo, Ch 17 IEM Theo`).
- **Outputs 1-16**: the console's outputs: source (with the bus, matrix or
  channel name), tap point, polarity, delay, and where each output goes
  (`AES50 A 1, Card 17…`).
- **AES50 A** and **AES50 B**: what the console sends on each AES50 port, in
  blocks of 8, then channel by channel what it finally carries
  (`Output 1 · MixBus 01 Theo IEM`). A stage box plays these channels on its
  outputs: on a DL32, output N is AES50 channel N (1-16), so the AES50 A view
  is the DL32's output patch.
- **Card**: what the console sends to the expansion card, track by track
  (`AES50 A 12 · Ch 12 Vx Theo`): what a computer records over USB.
- **Aux · P16 · AES · Rec**: the aux outputs, the P16 (Ultranet) outputs, the
  AES/EBU and 2-track recording outputs, the local XLR outputs (on consoles
  that have them) and the user routing (single-channel patches used by the
  UIN and UOUT blocks).

The patchbay only reads: the other views edit the routing. Blocks are edited
with the console's own names (`A1-8`, `OUT9-16`, `P161-8`…), with a plain
description beside them; output sources are listed with the names of their
strips.

![The AES50 A view: what the stage box outputs carry](img/gui-routing.png)

## Patch list

A PDF of the inputs and outputs to give to the venue's sound engineer, made
from the console's routing. The browser writes the PDF itself: nothing to
install. **Download the PDF** saves it
(`patch-list-the-demo-band-2026-10-30.pdf`); **Open it** shows it in a new
tab, to print.

- **Inputs**: one row per channel (1-32, then the aux inputs) with its name
  and scribble colour, the stage box socket it comes from (`DL32 in 12`,
  followed through the input routing and the user patches), and **48V** when
  its headamp has phantom power on. Ticked by default: the named channels
  that come from a stage box or the console's own inputs, once per socket.
  A name without a letter or a digit (`-`) counts as no name. A second channel
  on the same socket (a vocal copied for its singer's in-ears) is left out,
  and says *same input as ch 12*. So are the channels fed by the card, the
  USB player, an effect or a bus: nothing is plugged in on stage for them.
- **Outputs**: the stage box outputs (`DL32 out 13`) and the console's XLR
  outputs, with what they carry (`Matrix 3 · RappelL`); an output delay is
  added to the note (*delay 29.2 ms*). They are ticked by default when they
  carry something. A box's outputs count once a box is named or reported on
  its port, or a listed channel comes from it. The aux, P16 and AES/EBU
  outputs are listed unticked.
- **Notes**: a note per row (the mic, the DI, the stand), printed with
  what tabula adds (*stereo L (ch 7-8)*).
- **Title**, **Details** (the venue, the date) and **Contact** print at the
  top, with the console, its boxes (*Midas M32C*, *DL32 on AES50 A*) and the
  date the PDF was made.
- **Stage box on AES50 A** and **B** name the box in the sockets
  (`DL32 in 5`). Left empty, tabula uses the box the console reports
  (`/-stat/aes50/A`), else the port (`AES50 A 5`).
- **Paper**: A4 or Letter. **Print "Generated by Tabula" across each page**:
  a light watermark behind the rows, on by default. The foot of every page
  says it too, with the date and the page number.

tabula keeps the notes, the ticks and the title in `patchlist.json` in the
scenes folder (`-scenes`), for every engineer device and after a restart.
*Show the rows left out* lists the other rows, to tick them. Sixteen inputs
and sixteen outputs fit on one A4 page. The PDF uses Helvetica, which every
PDF reader has: names print as typed in French and most European languages
(Windows Latin-1), other characters as `?`.

![The Patch list page: the title, the stage box, a note per channel](img/gui-patchlist.png)

![The PDF: 16 inputs and 16 outputs on one A4 page, the watermark behind the rows](img/patchlist-pdf.png)

The demo band's patch list, as the page makes it:
[patch-list-the-demo-band.pdf](examples/patch-list-the-demo-band.pdf)
(16 inputs from a DL32, 16 DL32 outputs: in-ear mixes, wedges, effects,
the delay speakers and the PA).

## FX

**All** shows the 8 effect slots: the effect loaded in each, and where it
is used. FX 1-4 fed from a bus say which (`Fed by Bus 13 Fx Room`) and the
FX returns they come back on; a slot inserted on a strip says which strips
(`Inserted on Mtx 1 Façade (L), Mtx 2 (R)`, from the console's `/-insert`).
The strip names link to their Channel page.

![The 8 effect slots and where each is used](img/gui-fx.png)

**FX 1 … FX 8** open one slot: its effect (loading another one asks for a
confirmation, as the new effect starts from its defaults), its sources for
FX 1-4, and its parameters with their names, ranges and units as the console
has them. Dual effects show their two sides side by side.

**Tempo**: delays (DLY, 3TAP, 4TAP, D/RV, D/CR, D/FL, MODD) and
modulations (CRS, FLNG, PHAS, FILT, PAN, CR/R, FL/R) have a tap tempo. Tap
**TAP** (or the T key) on the beat: from the second tap, the delay's
`Time` is set to the beat, and each tap after it to the average of the
last four intervals; a pause of 3 s, or a tap far off the beat, starts a
new tempo. A tempo can also be typed, or taken from the setlist: a song
with a tempo (*Song name 120 bpm*, see [recording](recording.md)) shows
as *Playing* or *Next* with a button setting it. Each parameter has a
note value: the delay's `Time` is a quarter note unless another is chosen
(1/8. for a dotted eighth), and a speed in Hz makes one cycle per note.
The `Time` of a delay follows the tempo, its modulation's speed when it is
ticked; a modulation alone follows with its speed. The console's factors
and patterns (Factor L 3/2, Pattern 1/4X) still apply on top of `Time`.
A value out of a parameter's range stops at its end, with a note. The
header shows the tempo the console holds now, from the first parameter.

**Graphic EQs** (GEQ, GEQ2, TEQ, TEQ2) get a dedicated editor: 31 band
faders and the master level, side A or B for the dual ones, with the RTA
behind the bands. Drag a band up or down (Shift for fine moves, a touch
never makes it jump); the arrow keys pick a band and move it by 0.5 dB;
the selected band also has −, + and 0 dB buttons, and Flat resets every
band after a confirmation.

The RTA shows the input of the graphic EQ, before or after it. Choosing
the RTA source changes the console's state (`/-action/setrtasrc`), so it is
done only when writes are armed: opening the editor then points the RTA at
this EQ. Read-only, the editor shows the RTA of whatever source the console
has, and names it. The dB window follows the console's RTA settings
(`/-prefs/rta`: 30 dB under the RTA gain, or 60 dB).

![A dual graphic EQ on the wedges, with the RTA after the EQ: the cuts show in the spectrum](img/gui-geq.png)

## Scenes

The console's library, in six tabs: scenes, snippets, channel presets,
effect presets, routing presets and AES50/DP48 presets; a seventh, **Scene
files**, holds the scene files of the machine running tabula (below). Each tab lists the
slots in use (tick *Empty slots* to see all 100), with their name and, for
scenes, their note; the scene or snippet the console's scenes page
highlights is marked *current* (when the console shows scenes or snippets
there).

- **Recall** a scene or snippet, or **load** a routing or AES50 preset, after
  a confirmation that says what changes: for a scene, what its safes keep;
  for a snippet, what it holds.
- **Load…** a channel preset onto a strip, choosing the sections (headamp,
  configuration, gate, compressor, EQ, sends), or an effect preset into an FX
  slot.
- **Save** the current settings in a slot, with a name (and a note for
  scenes); a channel preset is saved from a strip, an effect preset from an
  FX slot. Saving over a used slot asks first.
- Open a slot (▾) to **rename**, **copy** it to another slot (not snippets:
  the console cannot) or **delete** it.

![Scenes saved on the console](img/gui-scenes.png)

Every command changes the console, so the page needs armed writes.

### Scene safes and snippet filters

What a recall changes can be checked, and chosen, before the show:

- **What every scene recall keeps**, under the scenes: the safes of the
  show, as on the console's SCENES → PARAM SAFE and CHAN SAFE pages, listed
  (*Input channels: Mute*, *Whole strips: Ch 12, L/R*), with **Choose what
  every recall keeps** to tick them: parts of the input channels (preamp,
  config, EQ, gate and compressor, insert, groups, fader and pan, mute),
  their sends to each mix bus, parts of the mix buses, of the console's
  settings (configuration, solo, routing, output patch, user in and out),
  whole strips (channels, aux and FX returns, buses, matrices, L/R, M/C,
  DCAs, effect slots; each shows its name), and the main levels.
- **This scene's recall keeps**, in a scene's slot (▾): its own safes
  (talkback, effects, mix buses, channels, configuration, preamps, output
  patch, routing), also named next to the scene (*keeps Preamps, Routing*).
  Scene 00 has none.
- A snippet's slot (▾) ticks **what it holds and changes**: parameters
  (preamp … mute, the sends by group, L/R and M/C, matrix sends), effect
  slots and console settings, of the ticked strips. The list says it in
  words (*Fader & pan of Ch 9-12*), and so does **Save snippet**, where the
  ticks fold under *Holds …*: a snippet holds what was ticked when it was
  saved, so tick before saving.

![What every scene recall keeps, and the safes of one scene](img/gui-safes.png)

Each tick writes the console at once (armed); the console applies them to
every recall, made from tabula, its own screen or another editor. The bits
are those of Maillot's protocol document; which parameters a few of them
cover is a guess (the emulator's choices are in
[emulator.md](emulator.md#scene-safes-and-snippet-filters)).

### Scene files

The `.scn` files kept in a folder of the machine running tabula
(`-scenes`, default `scenes` where tabula starts): a show prepared with
M32-Edit, saved by the console on a USB stick, or a backup of the console.

- **Open a file…** takes a scene file of the computer the browser runs on
  and keeps it in the folder (asking before replacing one of the same name).
- **Load…** first shows what the file changes on the console as it is now,
  and sends nothing yet: the +48 V switched on or off (with the channels
  each input feeds), the preamps and faders that go up by 6 dB or more, the
  strips muted and unmuted, the patch, the effects replaced; then every
  change, strip by strip, with its value before and after. Looking needs no
  armed writes, so a file can be checked long before the show.
- **Load**, in that window, sends the file to the console: every
  parameter it holds changes at once, as M32-Edit's PC → Mixer does, and the
  console's scene safes do not apply. A bar follows it (about 2,100 lines,
  a few seconds over Wi-Fi); lines the console does not know (a file from
  another model or firmware) and lines that are not scene settings (the
  console's preferences) are skipped and listed. It needs armed writes.
  Disarming while a file loads does not stop it halfway (half a scene is
  worse than either the old one or the new one): the button says
  *Disarms after the load*, the file is sent to its end, then writes
  disarm; click again to keep them armed.
  To keep the scene in the console's memory too, save it in a slot from the
  Scenes tab afterwards.
- **Save the console's settings as a file** writes the current settings as
  `<name>.scn`, which M32-Edit opens (reading needs no armed writes).
- ⤓ downloads a file, ✕ deletes it.
- **Backups**: before anything overwrites the console's settings (a scene
  file load, a replay, a recall of a scene, snippet, cue or preset, a file
  loaded from the USB stick, initialize, undo), tabula saves them as
  `Backup 2026-10-27 21.14.05.scn` in the same folder, listed apart, newest
  first. **Load** one to put the console back as it was. The newest 30 are
  kept (about 70 KB each); the same settings twice in a row are saved once.
  A backup that fails (a full disk) does not stop the load: the error shows
  here and in the log.

![Scene files kept on the machine running tabula](img/gui-scene-files.png)

![What a scene file changes, before it is loaded](img/gui-scene-changes.png)

### Initialize

The **Initialize** tab starts the console over, as its own
Setup → Initialize screen does, away from the recalls of a show:

- **The console**: every setting of the mix back to its default (names,
  gains, EQ, dynamics, sends, routing, effects). The scenes and presets
  stored in the console stay; tabula saves the settings as a backup scene
  file first.
- **The show**: the cues, scenes and snippets stored in the console are
  erased; the mix as it sounds stays.
- **The presets**: the channel, effect, routing and AES50 presets are
  erased.

Each asks first and needs armed writes. Nothing tabula keeps on its own
machine (sessions, scene files, setlist, accesses) is touched. Checked
against `tabula-emu`, not yet on the real M32.

## USB

The USB stick in the console, as on its USB recorder screen. The **USB
player** shows the file loaded, whether it plays, its elapsed and remaining
time, with |◀ (previous file), ◀◀ (rewind), ▶ Play / ❚❚ Pause, ■ Stop,
▶▶ (fast forward), ▶| (next file), and *Then the next file of the folder*
(the console's folder mode). ◀◀ and ▶▶ stay lit while the player winds:
pressed again, the player goes back to playing (or to its pause); ▶ Play
plays from where it is. Below, the current folder of the stick: **Open** a
folder (or the parent folder), **▶ Play** a WAV file, **Load…** a scene,
snippet, preset (channel, effect, routing, AES50/DP48) or show file into
the console, after a confirmation saying what it changes (the console
loads it from the stick). The file in the player is marked. Every command needs armed writes; the sound
goes where the console's routing sends its USB player. While the console
records to its stick, ■ Stop asks first, and says whether it is the backup
of tabula's recording ([Record](#record)) or a recording started on the
console.

![The console's USB stick and player](img/gui-usb.png)

The emulator has a stick too, with `-usb dir` ([emulator](emulator.md#usb-stick)):
its WAV files play and wind silently, time running, and it loads the
scenes, snippets, presets and shows of the folder.

## Browser

Every parameter of the console as a tree of its OSC paths: `ch`, then
`01` (with the channel's name), then `config`, `eq`, `mix`…, then the EQ
bands or the sends. Each row shows the node's current values as the console
writes them, and opens into an editor of its fields and the nodes below it;
a value can also be typed as on the console (`-6`, `1k20`, `GATE`). The
branches you open are remembered.

The filter searches paths and values (`/ch/01/eq`, `Theo`, `GATE`): the tree
keeps only the matches and opens down to them, as far as a couple of
hundred rows; the counts tell where the other matches are.

Writes that can stop a show ask first, saying what happens: the clock
source and sample rate, the network settings (`/-prefs/ip`, set IP), the
card's settings (`/-prefs/card`: the DN32-USB restarts), initialize
(console, library, show), undo, formatting or deleting on the X-Live! card,
locking or shutting down the console (`/-stat/lock`), and recalls written
by hand (`/-action/goscene`…). The same editors ask on every page.

## In-ears

The in-ear mix of one bus as a musician sees it on their phone: a desk of
tall faders, one per source sending to the bus, with the bus volume on the
right. The engineer can open any
bus here; musicians get only theirs. See [access](access.md).

## Check

A pre-show check, to find before the doors open what would spoil the
recording or the show. Each line is green (good), amber (to look at), red
(to fix) or grey (this machine cannot tell, or nothing to check), says what
it found and what to do; the page checks again every few seconds, and
*The show lasts* sets the length the disk is checked for (3 h by default,
remembered by the browser).

- **Console**: connected and synced, or why not (values that never
  answered: another firmware).
- **Link to the console**: the round trip and the requests left unanswered,
  measured by reading the console back, as in the top bar.
- **Card mode** (`/-prefs/card/USBmode`): the channels the card sends to
  the computer against what the audio settings expect, and the tracks
  recorded (the first number of `32/8`, as Maillot's document writes
  *32in/8out*; which way round is a guess).
- **Sample rate**: the console's (`/-prefs/clockrate`) against the audio
  settings'.
- **Audio device**: the device recorded from is there and is the console's
  card, as the Record page checks.
- **Disk**: what the show takes (the audio tracks, the console moves) against
  the free space of the sessions disk, how long fits, and that the sessions
  folder can be written.
- **Power**: on mains or on battery, and how much is left.
- **Sleep**: whether something keeps the laptop awake, and what closing the
  lid does (Linux: logind's `systemd-inhibit --list` and `HandleLidSwitch`;
  macOS: `pmset`). tabula does not keep the laptop awake itself yet.
- **Console's USB stick**: there when the backup on it is on.
- **Phones**: whether phones can reach tabula (`-http :8033`), at which
  addresses, and how many musicians have their mix open.
- **Recording**: nothing recorded or replayed now.

The Record page sums it up above **Start recording** (*Pre-show check: 2
to fix, 1 to look at*), with a link here.

![The pre-show check: the console and card are fine, the audio device is not connected, the disk is too small for 3 h](img/gui-check.png)

## Soundcheck

> **Experimental.** The guided soundcheck is being designed with live
> engineers: its steps, starting points and rules may change. It is
> marked *exp* in the tabs and on its page.

A guided soundcheck, for an engineer who wants a clean baseline fast on a
console they do not know, and for a trainee learning the order of a
soundcheck. It only proposes: a gain or a low cut is applied by a click,
armed and undoable like any other write, and it never raises a level by
itself. What it was doing is kept by the browser, so another page and
back carries on where it was.

1. **Channels**: what must be done before (PA and monitors, stage wiring,
   patch and names, +48 V, routing (channels to the main, sends to the
   monitor buses, buses to their outputs), the pre-show check's summary), then the
   channels to check, each with an **instrument profile** (lead vocal,
   kick, snare, bass, electric guitar…) guessed from its name (*Vx Theo*,
   *Caisse claire*, *Kick*) and changed from a list, then the **mic** on
   it: the most used for that instrument first (a survey of live
   engineers, ControlGeek), guessed from the name too (*Kick In 91A*,
   *Bass DI 133*), with its switches (the Beta 91A's contour, the e906's
   presence filter, a DI's pad). The mic gives the phantom and a starting
   gain.
2. **Steps**: starting points, line check, front of house, ring out the PA, ring out the
   monitors, all mics open, gain, low cut, EQ, dynamics, the musicians' monitors, the whole band, save; with
   three sets ready: *Quick baseline* (starting points, line check, gain, low cut, save),
   *Full soundcheck* and *Learning* (every step, each with its *Why?*
   open).
3. **Soundcheck**: one screen per step and per channel. The line check of
   every channel first, then the PA, then vocal mic by vocal mic (the Lead
   and Backing vocal profiles) its ring-out in the PA and in its wedge,
   all the mics open together, then channel by channel its gain, low cut,
   EQ and dynamics, while the musician plays it (or step by step). The list of the chosen channels, in their console colours,
   sits above each screen with a green tick on those done: *Done, next*
   goes on, and a tap on a channel goes straight to it, as musicians do
   not all arrive together and the drums are often first. Each screen
   says what to do and why, takes a note, and is *Done*, *Skipped* or to
   *Come back to*.
   Steps are tagged by who they need, in the list and on each screen:
   blue *Engineer alone* (line check, front of house, ring-outs, all
   mics open, save), before the band plays; purple *With the musicians*
   (gain, low cut, EQ, dynamics, monitors, whole band).
   - **Starting points**, once, before anyone plays: for every chosen
     channel the phantom, the starting gain, the low cut and polarity
     (snare bottom inverted), a gentle EQ (±3 dB) that only adds what the
     mic does not already do (the D6 stays flat, the 91A's contour
     switch takes the 400 Hz scoop, a dropped move says why), and the
     dynamics thought for the whole stage: one kick mic compressed, the
     inside one; kick gates keyed below 100 Hz and tom gates on each
     tom's fundamental; no gate on the snare; no compressor on toms,
     hi-hat, overheads, guitars; the bass compressed once on a bus named
     Bass when a DI and an amp mic carry it (the amp's low cut up to
     80 Hz); a limiter alone on the in-ear buses, 2:1 glue on the drum
     bus. The console is checked against these rules (a compressed kick
     out, a gated snare, an unkeyed tom gate, a bass compressed per
     channel, an in-ear limiter that compresses), and *Apply the starting
     points* writes them, undoable. The EQ and dynamics screens recall
     the channel's starting point. The engineer's own corrected scene
     (`testdata/scenes/patch-inge.scn`) is the test: from its patch alone,
     the wizard finds nothing to correct and proposes its settings.
   - **Line check**: the channel's meter, *Signal found* from −50 dBFS,
     and a red alert when another chosen channel has signal while this
     one is tested (bleed, or lines crossed): it is marked in the list
     too.
   - **Gain with the musician**: the loudest peak and the average of the last minute against
     the profile's target peak (−15 dBFS for voices and overheads, −12 for
     the rest, ±3 dB), and a button setting the headamp to bring the peak
     there (*Fine-tune* when it is on target already). A vocal mic's
     gain was set before its ring-out: this screen only fine-tunes it, and
     says to ring it out again past 3 dB.
   - **Low cut**: on or off, and from which frequency, as the profile says,
     set with a click.
   - **Front of house**: a first EQ of the PA on pink noise. The
     oscillator plays pink noise into L+R (after asking), a mic in the
     room on a channel is read by the RTA, averaged over 8 seconds and
     over as many places as wanted. The mic's own response is taken out:
     measurement mics (Behringer ECM8000, miniDSP UMIK-1, Dayton EMM-6,
     dbx RTA-M) are taken as flat, or from their calibration file (REW's
     format, a "frequency dB" line per point), and trusted from 25 Hz to
     12 kHz, 20 Hz to 16 kHz with the file; vocal mics (Shure SM58, Beta
     58A, Sennheiser e835, e845, e935, e945) as a fallback, their
     published curve taken out (approximated, ±2 dB, `lib/mics.ts`), only
     from 150 Hz to 8 kHz and with broad bands. Up to four bands are
     fitted on the main EQ (bands 2 to 5) against a flat target or a
     gentle tilt: cuts to −9 dB, boosts to +3 dB in all and only between
     100 Hz and 8 kHz, never filling a roll-off (`lib/autoeq.ts`). Applied
     with a click, measured again, then finished by ear with a reference
     track.
   - **Ring out the PA**, for each vocal mic, before the band: first its
     gain at show level (the engineer's voice, as loud as the singer, at the singer's place
     and distance), then the RTA on the main L/R after its EQ. The mic is
     raised in the PA until it just rings; *Mute the mic*, then *Cut*: a
     narrow cut on the mic's own EQ, so the other sources keep that
     frequency (a frequency ringing on every vocal mic goes on the main EQ).
     *Small room: the PA rings early* lists what moves the limit before
     any EQ: mains in front of the mics and as far forward as possible
     (about 6 dB per doubling of the distance), high and aimed at the
     audience away from walls and ceiling, a drape on a hard back wall,
     the singer close to the mic, fewer open mics, a quieter stage; past
     the room's critical distance moving the speakers no longer helps.
   - **Ring out the monitors**, for the same mic in front of its wedge
     (guessed from the bus named after the singer, or the biggest send
     not to an effect): the RTA on the wedge's bus after its EQ. The RTA
     is drawn as an analyser: a bar per tenth of an octave on a log axis
     from 20 Hz to 20 kHz, a dBFS scale that follows the level, each bar's
     peak held a moment. A band standing 10 dB above the octave around it
     turns red with its frequency and how far it stands out the moment it
     pops up, and is kept in a *Heard ringing* list once it held for five
     frames (about a quarter of a second). *Mute the wedge*, then *Cut*: a
     narrow cut of 6 dB on a free band of the bus EQ, 3 dB deeper if it
     rings again at the same place, down to 12 dB. The wedge is made to
     ring by raising it slowly or by bringing the mic closer to it.
   - **All mics open**: every vocal mic up together, in the PA and the
     wedges; nothing must ring (each doubling of open mics costs about
     3 dB of gain before feedback). tabula never raises a level: the
     engineer makes it ring. The order and the rules follow Yamaha, QSC,
     Sound On Sound, Shure, SoundGirls and FOH magazine (cited in the
     steps' *Why?*).
   - The others: what to listen for, and a link to the page that does it.
4. **Summary**: channels × steps, the notes, and the report to copy or
   download as text.

Everything the wizard knows about instruments and mics is in one JSON
file, apart from the code, for an engineer to read and correct:
[`web/src/data/soundcheck-presets.json`](../web/src/data/soundcheck-presets.json),
its fields explained in [soundcheck-presets.md](soundcheck-presets.md).
It lists the instruments and what each screen says, the words that
recognise an instrument or a mic in a channel name, the mics and DIs
(phantom, starting gain, what their voicing already does, their
switches), the most used mics per instrument, the starting filters and EQ
moves, the gates and compressors per instrument, the toms' keys and the
buses. Edit it and rebuild; `go test ./pkg/guided` checks it with Go's
standard library: an unknown field, an id that refers to nothing, a
ratio or key filter the console does not have, a move over 3 dB. Only the stage rules (one compressed kick, the bass
compressed as a group) are in the code, `web/src/lib/stage.ts`, and the
file's `about` describes them.

The targets are starting points from published practice: 10 to 15 dB
between the peaks and clipping ([ProSoundWeb](https://www.prosoundweb.com/setting-sound-system-and-mixing-console-gain-staging/)),
the low cut per instrument and the ring-out from Yamaha
([EQ](https://hub.yamaha.com/eq), [feedback](https://hub.yamaha.com/how-to-fight-feedback-part-2)),
[SoundGirls](https://soundgirls.org/ringing-it-out/) and
[QSC](https://support.qscaudio.com/en_US/sound-advice/sound-advice-%7C-how-to-ring-out-a-room-mains-and-monitors-to-eliminate-feedback),
the order from [Yamaha](https://hub.yamaha.com/proaudio/livesound/seven-ways-to-ensure-a-smooth-sound-check).

![The guided soundcheck: ringing out the monitors, the procedure and why](img/gui-soundcheck.png)

## Record

Without a console connected, **Start recording** records the audio alone
when its tracks are on, and the console joins the session once synced
([recording without the console](recording.md#quick-start)).

Record a show as a session, which keeps two things, as the page says above
**Start recording**:

- **Console**, always: the console's settings, not its sound. A snapshot of
  every setting when you start (a scene file that opens in M32-Edit), then
  every change, made on the console or here, with its time, and the markers
  you add (below).
- **Audio**, when **Audio tracks** is on: the sound of the console's USB
  card, one WAV file per track, in step with the console changes. Click
  the tracks to record in the list, named after what the console sends to
  each track of its card ([recording](recording.md#quick-start)); the page
  says how long the free space lasts with them. It warns when the device
  is not the console's card or not connected, and refuses to save more
  channels than the card has (32 channels from the laptop's 2-input card).
  When the audio settings were changed on the page and not saved, **Start
  recording** asks first: save them, discard them, or cancel, with what
  changed.
- **USB stick**, when **Backup on the console's USB stick** is on: the
  console's own recorder starts with the recording and writes a stereo WAV
  file to the console's stick, by itself: a backup that goes on if the
  laptop fails ([recording](recording.md#backup-on-the-consoles-usb-stick)).
  The card shows it recording, its time and file (`/R_20261026-203512.wav`),
  dropouts if the console reports some, and why it did not start (no stick,
  the player in use); the session details keep the file name.

![The backup on the console's USB stick, recording](img/record-usb-backup.png)

![Start recording asks about the audio settings not saved](img/audio-unsaved.png)

**Markers and the setlist.** While recording, **⚑** in the top bar, on
every page, adds a marker; so does the M key, anywhere but in a text field
(held down, it adds one). With a **setlist**, typed on the Record page one
song per line before the show (a number typed in front is left out:
tabula numbers them), one tap marks the next song with its name, *3. Song
name*, and moves on: the button shows the song it marks next (on a phone,
its number). **▾** next to it marks another song (a song played out of
order, then the setlist goes on from it), goes back one song or skips one,
or adds a marker with a label of yours (*Break*, *Encore*); empty, a
timed marker. A toast says what was marked and when. The setlist is kept
by tabula next to the sessions (it survives a restart) and shared by the
engineer's devices: two of them marking at once never mark the same song
twice. On the Record page, *Next to mark* says where it is, with ◀ Back
one, Skip one ▶ and From the first; the marker field of the recording
marks with a label typed, or the next song when empty.

![The top bar while recording: the next song to mark, and its menu](img/marker-menu.png)

**Stop recording** asks first: the session and its audio end there.
Disconnecting, or connecting to another console, asks too while a recording
runs (see [Connect](#connect)).

When the audio of a recording fails, the top bar says *REC ⚠ NO AUDIO* and
a red bar under the pages says why, on every page; the Record page tells
what to do, and **Start the audio** starts it again in the same session
once the device is fixed ([recording](recording.md#when-the-audio-is-not-recorded)).

The session list says for each one how many console changes and markers it
holds, and whether it has audio. Replay a session onto the console or the
emulator, from a time or a marker, in real time (1×) or faster or slower
(0.5× to 8×; writes must be armed): it moves the console as recorded, each
change at its recorded time. Ticked **Virtual soundcheck**, a session with
audio also plays its tracks to the console's card, in step, at 1×: the
console mixes the show again without the band; tabula can switch the
console's inputs to the card (routing PLAY) for the time of it and back at
the end, and says which inputs the PLAY routing takes from the card
([recording](recording.md#virtual-soundcheck)). The audio settings tell
which player plays them (*Play the tracks to*, and *Command to play them*
for a custom recorder). Export it for
Reaper or Audacity to listen to the audio with the markers. The details of
a session also show the setlist it was recorded with, each song with the
time it was marked (*Replay from here*), what it keeps of the console at
the start, with
**⤓ Scene (.scn)** to open it in M32-Edit, and **Delete this session…**
removes it, audio included, after asking. **Take it home** downloads the
whole session as one zip, or copies it to a USB disk plugged into the
machine running tabula, its tracks as recorded (WAV) or in FLAC (about half
the size), without writing anything on that machine's disk; the copy checks
the disk has room first, shows its progress and can be cancelled
([recording](recording.md#taking-a-show-home)). When lines of its change log could
not be read (a recording cut short by a power cut), the details say how many
changes are missing, and where. See [recording](recording.md#replaying-a-session) and the
[API](API.md#recording-and-replay) for the session format.

## CUE

Listen to a channel of the console's card live, on this device (a phone
too) or on the machine running tabula: tap a channel (**Mono**) or a pair
(**Stereo pairs**, heard left and right), tap again to stop. The page says
what is heard: the card's signal as recorded, after the headamp and before
EQ, dynamics, effects and fader, 0.2 to 0.6 s late on a phone. The card
must be captured: while recording, or with **Listen without recording**.
See [recording](recording.md#live-cue).

## Access

Add musicians, viewers and other engineers, and connect their devices with
QR codes that each work once. The devices are listed under their person, to
disconnect one or all of them. Set, change or remove the
engineer password, and sign out the devices signed in with it. Each person
and device says whether a page is open with it now (*Online*, with
the device's address) or when it was last seen, and the page counts the
people online: at the soundcheck, you see whose phone is on. See
[access](access.md#codes-and-devices).

Opened as `#/access/tablet` (what the demo launchers open), the page starts
with **Connect a tablet**: a code for an engineer named *Tablet*, added the
first time, with this computer's IP address, and a short
address and 8 digits to type when the tablet cannot scan it.

## Connect

Find the consoles on the network (a broadcast that X32/M32 consoles and
`tabula-emu` answer) or type an address, connect and follow the sync. A
console that does not answer is asked again every few seconds (the page
says why) until it does; connecting to another address replaces it, so the
buttons stay usable meanwhile. While a recording runs, **Disconnect** and
every connect button ask first: they end the recording, with its audio.
Once connected, *Link* says how the link to the console is doing: the round
trip of a request, the requests left unanswered (of the last 100), and the
changes lost on the network that reading the console back found again,
with the last one.

**This tabula** says which version runs (`v0.2.0`; a build from a git
clone says its commit, `dev 9f91019`, with a `+` when it holds changes not
committed), since when (a tabula restarted during the show shows it), and
where it keeps its files: its log, the sessions, the scene files and the
accesses. The version is also in the tooltip of the **tabula** logo, on
every page.

A link leads to the **source code**: here, in a musician's **Options**, and
at the bottom of a viewer's pages. If you let others use a tabula you
modified, the AGPL asks you to offer them its source: change the address in
`web/src/components/SourceLink.tsx`.

**Updated while a page is open.** A page left open on a phone while tabula
was updated (or restarted with another version) still runs the old GUI: a
bar asks to reload it, on the in-ear page too.
