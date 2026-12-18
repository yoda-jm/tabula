# Guided soundcheck presets

The guided soundcheck (docs/gui.md, "Soundcheck") takes what it knows about
instruments, mics and their starting settings from one file,
[`web/src/data/soundcheck-presets.json`](../web/src/data/soundcheck-presets.json).
This page explains its fields. Every value is a starting point: thresholds
and gains are set at the soundcheck, on the real sound.

The file is plain JSON: the web app reads it when it is built, and
`go test ./pkg/guided` reads it with Go's standard library and refuses a
field it does not know, an id that refers to nothing, or a value the console
has no setting for. Run it after an edit; `make test` and the CI run it too.

Units are in the field names: `Hz`, `dB`, `dBFS`, `ms`. An `id` (`kick`,
`beta91a`) is how other entries refer to an entry.

## Recognising names

Channel and bus names are recognised in lower case, by two lists:

- `contains`: anywhere in the name, even inside a word: `tom` matches
  *Toms*. `a+b` means both, b after a: `snare+bot` matches *Snare bottom*.
- `words`: only as a word of their own, numbers may follow: `oh` matches
  *OH1* and *OH L*, not *John*.

The first entry that matches wins, so the order of `recogniseInstruments`
and of `mics` matters: *backing* comes before *vocal*, *snarebot* before
*snare*.

## `instruments`

| Field | What it is |
| --- | --- |
| `id` | `vocal`, `kick`, `toms`… `other` must exist: names recognised as nothing. |
| `name` | Shown in the wizard. |
| `targetPeakDbfs` | The peak to aim for at the gain step. |
| `say` | What the line check, gain, EQ and dynamics screens say. |
| `mostUsedMics` | Mic ids offered first, most used first. |
| `filters` | `mic`, and `di` when it can come from a DI: `lowCutHz`, `highCutHz` (0: none). |
| `moves` | Starting EQ moves, at most ±3 dB: `source`, `gainDb`, `freqHz`, `q`, `tag`, `why`. |
| `gate`, `compressor` | Ids in `gates` and `compressors`, empty for none. |
| `dynamicsWhy` | Shown with the dynamics. |

A move's `source` is `mic` (any mic), `di` (a DI: then only the `di` moves
apply) or a mic id (that mic only, as the SM57's −2 dB at 350 Hz on a
guitar amp).

A move's `tag` says what it does: `weight`, `scoop`, `click`, `body`, `box`,
`presence`, `proximity`, `snares`, `attack`, `clang`, `mud`, `definition`,
`boom`. A mic whose `alreadyDoes` has the tag, or a switch set on it that
does it, drops the move; a switch that could do it is suggested instead.

## `recogniseInstruments`

`instrument` and its `contains` and `words`, in order of priority.

## `mics`

| Field | What it is |
| --- | --- |
| `id`, `name` | `beta91a`, *Shure Beta 91A*. `mic` and `di` are reserved. |
| `type` | `dynamic`, `condenser`, `boundary` or `di`. |
| `phantom` | 48 V needed. |
| `startGainDb` | Preamp gain to start from. |
| `alreadyDoes` | Tags its voicing already does. |
| `switches` | `id`, `label`, the tags it `does`, and the `advice` shown. |
| `recognise` | `contains` and `words` that name it in a channel name. |
| `note`, `source` | A note, and the page it comes from. |

## `compressors` and `gates`

By id. A compressor: `ratio` as the console names it (`1.1`, `1.3`, `1.5`,
`2.0`, `2.5`, `3.0`, `4.0`, `5.0`, `7.0`, `10`, `20`, `100`),
`thresholdDb`, `attackMs`, `releaseMs`, `detector` (`PEAK` or `RMS`),
`knee`. A gate: `thresholdDb`, `rangeDb`, `attackMs`, `holdMs`,
`releaseMs`, and its key filter `keyFilter` (`LC6`, `LC12`, `HC6`, `HC12`,
or a band of Q `1.0` to `10.0`) at `keyFreqHz`.

## `toms`

Each tom's gate key and low cut, from the smallest to the floor tom, last.
Fewer toms take the first rows and the floor row.

## `buses`

`role` (`iem`, `drums`, `bass`), the names that recognise it, and its
`compressor`.

## In the code

The stage rules are in `web/src/lib/stage.ts`: one kick mic compressed, the
inside one; the bass compressed once on a bus named Bass when a DI and an
amp mic carry it, the amp mic's low cut then 80 Hz; snare bottom polarity
inverted.
