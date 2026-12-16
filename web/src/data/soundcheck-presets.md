# Guided soundcheck: presets

Everything the guided soundcheck knows about instruments, mics and their
starting settings is in this file. The code only reads these tables: it
applies the stage rules at the end of this page, and nothing else.

Edit a value and rebuild to change what the wizard proposes. Every value is
a **starting point**: thresholds and gains are always set at the soundcheck,
on the real sound.

How to read the tables:

- Frequencies are in Hz, gains and levels in dB, times in ms.
- An **id** (`kick`, `beta91a`) is the name the other tables use to refer
  to a row. Keep it short, lower case, without spaces.
- A list is written with commas: `sm57, beta56a, e604`.
- `-` or an empty cell means none.

## Instruments

The instrument profiles, in the order the channel page lists them.
*Target peak* is the loudest peak the gain step aims at, in dBFS: 12 dB
under clipping, 15 for what grows louder at the show or varies (voices,
overheads), within the 10 to 15 dB of ProSoundWeb. The last four columns
are what the screens say while the musician plays.

| Id | Instrument | Target peak | Line check | Gain | EQ | Dynamics |
| --- | --- | --- | --- | --- | --- | --- |
| vocal | Lead vocal | -15 | Speak into the mic, close. | Ask for the loudest chorus at full voice: singers sing louder at the show. | Look at 200-400 Hz if it sounds boxy and around 2.5 kHz if it is harsh; boosting 2-3 kHz makes a voice harsh fast. | A compressor holds the voice steady; no gate. |
| backing | Backing vocal | -15 | Speak into the mic, close. | Ask for the loudest harmony, sung as at the show. | Leave room for the lead: cut rather than boost. | A light compressor if the singer moves a lot; no gate. |
| kick | Kick | -12 | A few hits on the kick. | Steady hits at show strength: the peaks are far above the average, set on the peaks. | Mud is usually around 300-400 Hz; the beater's click sits higher. | A gate keeps the rest of the kit out of it. |
| snarebot | Snare bottom | -15 | A few hits on the snare. | Hits at show strength: the bottom mic hears the snares. | Only the snares: polarity inverted against the top mic. | None. |
| snare | Snare | -12 | A few hits on the snare. | Hits at show strength, rim shots included if the drummer plays them. | Ring and boxiness live in the mids: cut narrow where it rings. | No gate: the hi-hat bleed makes it chatter. A compressor with a slow attack keeps the crack. |
| toms | Tom | -12 | A few hits on the tom. | Fills at show strength. | Cut the boxy low mids rather than boosting the attack. | A gate keyed on the tom, set so it opens on every hit. |
| hihat | Hi-hat | -15 | A few strokes on the hi-hat. | A groove at show strength. | There is little below its low cut worth keeping. | None. |
| overheads | Overheads | -15 | A cymbal crash. | The whole kit at show strength: overheads hear everything. | Keep them natural: they are the picture of the kit. | None. |
| percussion | Percussion | -12 | A few hits. | The loudest pattern of the show. | Cut what rings; keep the body of a cajon or a djembe. | Usually none. |
| bass | Bass | -12 | A note, low. | Play the loudest part, slap included if any. | Keep the low end; mud sits around 200-300 Hz. | A compressor evens the notes out, once for the whole bass. |
| eguitar | Electric guitar | -12 | A chord. | The loudest sound of the show, solo or distortion. | Cut the boom of the amp rather than boosting the presence. | Usually none: the amp compresses already. |
| aguitar | Acoustic guitar | -12 | A chord. | Strummed at show strength. | The body's boom feeds back first: cut it narrow if it rings. | A light compressor if it is strummed and picked. |
| keys | Keys | -12 | A chord. | The loudest sound of the set (ask for the patch list). | Usually little: the sound is made by the player. | None, usually. |
| other | Other | -12 | A sound into the channel. | Play the loudest part of the show. | Cut what is too much before boosting anything. | Only if needed. |

## Recognising the instrument from the channel name

Checked from top to bottom: the first row that matches wins, so the more
precise rows come first (*snare bottom* before *snare*, *kick* before
*bass* for "bass drum"). Names are compared in lower case.

- **Contains**: the word may be anywhere, even inside another word
  (`tom` matches "Tom1" and "Toms").
- **Words**: only as a word of its own, numbers may follow (`oh` matches
  "OH L" and "OH1", not "John").
- `a+b` means both, `b` after `a` (`snare+bot` matches "Snare Bottom" and
  "SnareBot").

| Instrument | Contains | Words |
| --- | --- | --- |
| backing | choeur, chœur, backing, back voc, harmon | bv |
| vocal | voix, vox, voc, chant, lead, sing, speech, parole | vx, mc |
| kick | kick, grosse, bass drum, bassdrum | gc, bd |
| snarebot | snare+bot, snare+bt, snare+under, snare+dessous, caisse claire+dessous, cc+dessous | |
| snare | snare, caisse claire, caisse | cc, sn |
| toms | tom, floor | ft |
| hihat | hat, charley, charleston | hh |
| overheads | overhead, cymb, ride | oh |
| bass | basse, bass | |
| aguitar | acc, acou, folk, nylon, uku | agt |
| eguitar | guit, gtr | egt |
| keys | key, clav, piano, synth, orgue, organ, kbd, rhodes | |
| percussion | perc, cajon, djembe, bongo, conga, hang, shaker, tamb | |

## Mics and DIs

*48 V*: whether it needs phantom power. *Start gain*: a starting headamp
gain. *Already does*: what its voicing already does to its source, so the
console does not do it again (see the tags under *Starting EQ*).

| Id | Mic | Type | 48 V | Start gain | Already does | Note | Source |
| --- | --- | --- | --- | --- | --- | --- | --- |
| beta91a | Shure Beta 91A | boundary | yes | 20 | | Inside the kick, on the pillow. Built-in preamp: phantom required, hot output. | https://www.shure.com/en-GB/products/microphones/beta_91a |
| beta52a | Shure Beta 52A | dynamic | no | 30 | click | Kick, a presence peak around 4 kHz for the beater. | https://www.shure.com/en-US/products/microphones/beta_52a |
| d6 | Audix D6 | dynamic | no | 30 | weight, scoop, click | Voiced for the kick: deep lows, scooped mids, attack. Almost no EQ. | https://audixusa.com/cdn/shop/files/D6_V3_1221.pdf |
| sm57 | Shure SM57 | dynamic | no | 32 | presence | A presence rise in the upper mids; proximity effect close up. | https://www.shure.com/es-MX/articulos/whats-the-difference-between-shures-sm57-and-beta57 |
| beta56a | Shure Beta 56A | dynamic | no | 30 | presence | Supercardioid, a presence rise for drums; aim its back at the hi-hat. | https://www.fullcompass.com/common/files/469-ShureBeta56SpecSheet.pdf |
| e604 | Sennheiser e604 | dynamic | no | 28 | | Clip-on, fairly neutral, fast: toms and snare bottom. | https://www.sennheiser.com/en-au/catalog/products/microphones/e-604 |
| md421 | Sennheiser MD 421 | dynamic | no | 28 | | Toms, bass and guitar amps; a five-position bass roll-off. | https://www.sennheiser.com/en-us/catalog/products/microphones/md-421-ii |
| sm81 | Shure SM81 | condenser | yes | 22 | | Small condenser, flat: hi-hat, overheads, acoustic guitar. | https://www.shure.com/en-US/products/microphones/sm81 |
| sm137 | Shure SM137 | condenser | yes | 20 | | Small condenser, very flat, soft top. | https://www.sweetwater.com/store/detail/SM137 |
| nt5 | Rode NT5 | condenser | yes | 25 | | Small condenser, flat; usually a pair. | https://edge.rode.com//pdf/products/79/NT5_Datasheet_FA.pdf |
| m88 | Beyerdynamic M 88 TG | dynamic | no | 28 | | Hypercardioid, very extended lows: bass amp, kick. | https://www.fullcompass.com/common/files/2195-M88TGTechSpecs.pdf |
| e906 | Sennheiser e906 | dynamic | no | 30 | | Flat against the grille. Set its presence filter before any console EQ. | https://www.sennheiser.com/en-us/catalog/products/microphones/e-906 |
| sm58 | Shure SM58 | dynamic | no | 40 | presence | Brightened mids and a bass roll-off for the voice. | https://www.shure.com/en-US/products/microphones/sm58 |
| beta58a | Shure Beta 58A | dynamic | no | 38 | presence | Supercardioid, bright mids, lows rolled off against proximity. | https://recordinghacks.com/microphones/shure/beta-58a |
| e935 | Sennheiser e935 | dynamic | no | 38 | presence | Cardioid, a presence rise. | https://www.sennheiser.com/en-us/catalog/products/microphones/e-935 |
| e945 | Sennheiser e945 | dynamic | no | 38 | presence | Supercardioid, a presence rise. | https://www.sennheiser.com/en-us/catalog/products/microphones/e-945 |
| di-active | Active DI (BSS AR-133, Countryman 85…) | di | yes | 15 | | Phantom or battery. Set the pad for the source. | https://www.fullcompass.com/prod/035141-bss-audio-ar133-ar-133 |
| di-passive | Passive DI (Radial JDI…) | di | no | 30 | | No phantom needed; more gain than an active DI. | https://www.radialeng.com/product/jdi |

### Switches on the mic

What a switch does when it is set (same tags as *Already does*), and what
the wizard says to set on the mic when the console would otherwise do it.

| Mic | Id | Switch | Does | Advice |
| --- | --- | --- | --- | --- |
| beta91a | contour | Contour switch on (−7 dB at 400 Hz) | scoop, click | the contour switch on the mic does it |
| md421 | rolloff | Bass roll-off set | mud | the bass roll-off switch on the mic does it |
| e906 | presence | Presence filter set | presence | the three-position presence filter on the mic does it |
| di-active | pad | Pad set | | pad 0 dB on a passive bass, −20 or −40 dB from an amp's output |

### Recognising the mic from the channel name

Same rules as for the instrument. "Kick In 91A" gives a Beta 91A, "Bass DI
133" an active DI.

| Mic | Contains | Words |
| --- | --- | --- |
| beta91a | 91a | 91 |
| beta52a | 52a | 52 |
| d6 | | d6 |
| beta56a | 56a | 56 |
| sm57 | sm57 | 57 |
| e604 | 604 | |
| md421 | 421 | |
| sm81 | sm81 | 81 |
| sm137 | 137 | |
| nt5 | nt5 | |
| m88 | m88, m 88 | |
| e906 | 906 | |
| beta58a | beta58, beta 58, b58 | |
| sm58 | sm58 | 58 |
| e935 | 935 | |
| e945 | 945 | |
| di-active | ar133, ar-133 | di, 133 |
| di-passive | jdi | |

### Most used mics

Offered first in the mic list of each instrument, most used first: the most
common choices in a survey of live engineers (ControlGeek, 2014,
https://www.controlgeek.net/blog/2014/3/26/classic-mic-list-survey-results),
then other common ones. Every other mic follows.

| Instrument | Mics |
| --- | --- |
| kick | beta91a, beta52a, d6, m88 |
| snare | sm57, beta56a, e604 |
| snarebot | sm57, e604 |
| toms | e604, md421, beta56a, sm57 |
| hihat | sm81, sm137, nt5 |
| overheads | sm81, nt5, sm137 |
| bass | di-active, di-passive, sm57, md421, m88 |
| eguitar | sm57, e906, md421 |
| aguitar | di-active, sm81, sm57 |
| vocal | sm58, beta58a, e935, e945 |
| backing | sm58, beta58a, e935, e945 |
| keys | di-active, di-passive |
| percussion | sm57, sm81, e604 |

## Starting EQ

### Filters

The low cut, and the high cut where there is one. *Source*: `mic` for any
mic, `di` when the channel is on a DI. The low-cut step suggests the same
low cut.

| Instrument | Source | Low cut | High cut |
| --- | --- | --- | --- |
| kick | mic | 30 | |
| snare | mic | 90 | |
| snarebot | mic | 150 | |
| toms | mic | 80 | |
| hihat | mic | 250 | |
| overheads | mic | 170 | |
| bass | mic | 40 | |
| bass | di | 35 | 7000 |
| eguitar | mic | 90 | 9000 |
| aguitar | mic | 80 | |
| aguitar | di | 80 | |
| vocal | mic | 100 | |
| backing | mic | 120 | |
| keys | mic | 40 | |
| percussion | mic | | |
| other | mic | | |

### Moves

Gentle moves, ±3 dB at most, as engineers commonly start. Each is tagged
with what it does: a mic whose *Already does* has that tag, or a switch
set on the mic that does it, drops the move, and the wizard says why. A
switch that could do it but is not set is suggested on the mic instead.

*Source*: `mic` for any mic, `di` for a DI (then only the `di` rows
apply), or a mic's id for a move only that mic calls for.

Tags: weight, scoop, click, body, box, presence, proximity, snares,
attack, clang, mud, definition, boom.

| Instrument | Source | Gain | Freq | Q | Tag | Why |
| --- | --- | --- | --- | --- | --- | --- |
| kick | mic | +2 | 60 | 1 | weight | weight |
| kick | mic | -3 | 400 | 1.4 | scoop | boxiness |
| kick | mic | +2 | 4000 | 1.4 | click | the beater's click |
| snare | mic | +2 | 200 | 1.4 | body | body |
| snare | mic | -2 | 450 | 2 | box | boxiness |
| snare | mic | +2 | 5000 | 1.4 | presence | crack |
| snarebot | mic | -3 | 400 | 1.4 | box | boxiness |
| snarebot | mic | +2 | 5500 | 1.4 | snares | the snares |
| toms | mic | -3 | 400 | 1.4 | box | boxiness |
| toms | mic | +2 | 4000 | 1.4 | attack | attack |
| hihat | mic | -2 | 1000 | 2 | clang | clang |
| overheads | mic | -2 | 400 | 1.4 | mud | mud |
| bass | mic | -2 | 250 | 1.4 | mud | mud |
| bass | di | -2 | 300 | 1.4 | mud | mud |
| bass | di | +2 | 1800 | 1.4 | definition | definition |
| eguitar | sm57 | -2 | 350 | 2 | proximity | proximity build-up, close to the grille |
| aguitar | mic | -2 | 200 | 1.4 | boom | the body's boom |
| aguitar | di | -2 | 200 | 1.4 | boom | the body's boom |
| vocal | mic | -2 | 280 | 1.4 | proximity | proximity |
| vocal | mic | +2 | 3000 | 1.4 | presence | presence |
| backing | mic | -2 | 280 | 1.4 | proximity | proximity |
| backing | mic | +2 | 3000 | 1.4 | presence | presence |

## Dynamics

### Compressors

*Ratio* as the console writes it (`4.0`, `100`). *Detector*: PEAK or RMS.
*Knee*: 0 (hard) to 5 (soft).

| Id | Ratio | Threshold | Attack | Release | Detector | Knee |
| --- | --- | --- | --- | --- | --- | --- |
| kick | 4.0 | -20 | 25 | 70 | PEAK | 1 |
| snare | 3.0 | -20 | 12 | 90 | PEAK | 1 |
| bass | 4.0 | -20 | 30 | 180 | RMS | 2 |
| vocal | 3.0 | -20 | 7 | 120 | RMS | 2 |
| backing | 2.0 | -20 | 10 | 150 | RMS | 2 |
| acoustic | 2.0 | -20 | 15 | 150 | RMS | 2 |
| drumbus | 2.0 | -15 | 30 | 150 | RMS | 2 |
| limiter | 100 | -3 | 0 | 50 | PEAK | 0 |

### Gates

*Key filter*: what the gate listens to, as the console names it (`HC12`
is a 12 dB high cut: the gate hears only below the frequency; `2.0` is a
band of that Q around it).

| Id | Threshold | Range | Attack | Hold | Release | Key filter | Key freq |
| --- | --- | --- | --- | --- | --- | --- | --- |
| kick | -30 | 30 | 0 | 30 | 120 | HC12 | 100 |
| tom | -35 | 15 | 0 | 50 | 300 | 2.0 | |

### Per instrument

The gate and compressor of each instrument, by their ids above. An
instrument not listed has none.

| Instrument | Gate | Compressor | Why |
| --- | --- | --- | --- |
| kick | kick | kick | Gate keyed below 100 Hz, so the snare and the toms do not open it. |
| snare | | snare | No gate: the hi-hat bleed makes a snare gate chatter. A slow attack keeps the crack. |
| toms | tom | | Gate keyed on the tom's fundamental, so the snare and the cymbals do not open it. No compressor: the gate and the drum bus are enough. |
| bass | | bass | |
| vocal | | vocal | No gate on a voice. |
| backing | | backing | |
| aguitar | | acoustic | |
| eguitar | | | No dynamics: the amp compresses already. |

### Toms, from the smallest to the floor

Each tom's gate key (its fundamental, to tune by ear) and low cut, by its
place among the tom channels. With one tom, the first row; the floor tom
is always the last row.

| Tom | Key freq | Low cut |
| --- | --- | --- |
| 1 | 150 | 80 |
| 2 | 120 | 70 |
| 3 | 100 | 70 |
| 4 | 90 | 70 |
| floor | 90 | 60 |

### Buses

A bus is recognised from its name, with the same rules as the
instruments, and gets these dynamics.

| Role | Contains | Words | Compressor |
| --- | --- | --- | --- |
| iem | in-ear, inear, ears | iem, ear | limiter |
| drums | drum, batt | kit, drm | drumbus |
| bass | bass, basse | | bass |

## Stage rules

These are in the code (`web/src/lib/stage.ts`), not in a table, because
they look at the whole stage:

- **One compressor per drum.** With two kick mics, only the one inside
  (a boundary mic, or a channel named *in*) is compressed.
- **The bass compressed once.** When a DI and an amp mic both carry the
  bass, neither channel is compressed: the *bass* compressor goes on a bus
  named Bass fed by both, and the amp mic's low cut goes up to 80 Hz so the
  DI carries the low end.
- **Snare bottom** has its polarity inverted against the top mic.
- **The check** flags a compressor on a kick out, tom, hi-hat, overhead,
  guitar or snare bottom; a bass compressed per channel; a gate on the
  snare, a voice, a hi-hat, overheads, bass or guitars; a kick or tom gate
  without its key filter; an in-ear bus without a limiter, or with one
  that compresses (ratio under 20 or threshold under −6 dB).

Sources: Sound On Sound, *Engineering bass guitars live*
(https://www.soundonsound.com/techniques/engineering-bass-guitars-live);
Sweetwater, *Live mix compression: use carefully*
(https://www.sweetwater.com/insync/live-mix-compression-use-carefully/);
the mics' own data sheets, linked in their table.
