// The guided soundcheck's presets, from data/soundcheck-presets.json: what
// it knows about instruments, mics and their starting settings, kept apart
// from the code for an engineer to read and correct (docs/soundcheck-presets.md
// explains each field). The Go side checks the same file with its standard
// library (pkg/guided). lib/guided.ts and lib/stage.ts use these types.

import data from "../data/soundcheck-presets.json";

export interface Recognise {
  /** anywhere in the name, even inside a word; "a+b": both, b after a */
  contains: string[];
  /** only as a word of their own, numbers may follow */
  words: string[];
}

export interface Filters {
  lowCutHz: number;
  highCutHz: number;
}

export interface PresetMove {
  /** "mic", "di" or a mic's id */
  source: string;
  gainDb: number;
  freqHz: number;
  q: number;
  tag: string;
  why: string;
}

export interface PresetInstrument {
  id: string;
  name: string;
  targetPeakDbfs: number;
  say: { lineCheck: string; gain: string; eq: string; dynamics: string };
  mostUsedMics: string[];
  filters: Record<string, Filters>;
  moves: PresetMove[];
  gate: string;
  compressor: string;
  dynamicsWhy: string;
}

export interface PresetSwitch {
  id: string;
  label: string;
  does: string[];
  advice: string;
}

export interface PresetMic {
  id: string;
  name: string;
  type: string;
  phantom: boolean;
  startGainDb: number;
  alreadyDoes: string[];
  switches: PresetSwitch[];
  recognise: Recognise;
  note: string;
  source: string;
}

export interface PresetComp {
  ratio: string;
  thresholdDb: number;
  attackMs: number;
  releaseMs: number;
  detector: string;
  knee: number;
}

export interface PresetGate {
  thresholdDb: number;
  rangeDb: number;
  attackMs: number;
  holdMs: number;
  releaseMs: number;
  keyFilter: string;
  keyFreqHz: number;
}

export interface Presets {
  about: string[];
  instruments: PresetInstrument[];
  recogniseInstruments: ({ instrument: string } & Recognise)[];
  mics: PresetMic[];
  compressors: Record<string, PresetComp>;
  gates: Record<string, PresetGate>;
  toms: { tom: string; keyFreqHz: number; lowCutHz: number }[];
  buses: ({ role: string; compressor: string } & Recognise)[];
}

export const PRESETS_DATA = data as Presets;

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * A name matcher: "contains" anywhere ("a+b": both, b after a), "words"
 * only as a word of their own, numbers may follow.
 */
export function matcher({ contains, words }: Recognise): (name: string) => boolean {
  const res = words.map((w) => new RegExp(`(^|[^\\p{L}\\p{N}])${esc(w.toLowerCase())}(?!\\p{L})`, "u"));
  const parts = contains.map((c) => c.toLowerCase().split("+"));
  return (name) => {
    const n = name.toLowerCase();
    if (res.some((re) => re.test(n))) return true;
    return parts.some((ps) => {
      let at = 0;
      for (const p of ps) {
        const i = n.indexOf(p, at);
        if (i < 0) return false;
        at = i + p.length;
      }
      return true;
    });
  };
}

/** guesser gives the id of the first entry whose name matches, in order. */
export function guesser<T extends Recognise>(entries: T[], id: (e: T) => string): (name: string) => string | undefined {
  const ms = entries.map((e) => ({ id: id(e), match: matcher(e) }));
  return (name) => ms.find((m) => m.match(name))?.id;
}
