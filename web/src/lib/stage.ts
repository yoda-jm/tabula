// The stage patch, as an engineer prepares it: each channel's instrument,
// then the mic on it. From the mic come the phantom power, a starting gain
// and the switches to set on the mic itself; from the mic and the source
// together, a starting EQ that only adds what the mic does not already do
// (a D6 is voiced for a kick: it stays flat); and from the whole stage, the
// dynamics: nothing stacked, the bass compressed once as a group, keyed
// gates on kicks and toms, a limiter alone on the in-ears.
//
// Starting points, not settings: thresholds and gains are set at the
// soundcheck, on the real sound.

import { guesser, list, matcher, num, table } from "./presets";

export type MicType = "dynamic" | "condenser" | "boundary" | "di";

/** What a mic already does to its source, so the console need not. */
export type Tag = "weight" | "scoop" | "click" | "body" | "box" | "presence" | "proximity" | "snares" | "attack" | "clang" | "mud" | "definition" | "boom";

export interface MicSwitch {
  id: string;
  label: string;
  /** what the switch does when set, so the console need not */
  does: Tag[];
  /** what to set on the mic, said when the console would otherwise do it */
  advice: string;
}

export interface SourceMic {
  id: string;
  name: string;
  type: MicType;
  /** needs phantom power */
  phantom: boolean;
  /** a starting headamp gain, dB */
  gain: number;
  /** what its voicing already does */
  does: Tag[];
  switches?: MicSwitch[];
  /** moves this mic calls for on a source, on top of the source's own: what its placement adds */
  moves?: Record<string, Move[]>;
  note: string;
  url: string;
}

const yes = (cell: string) => /^(yes|oui|on|true|1)$/i.test(cell.trim());

/** SWITCHES are the switches on the mics, from the presets page. */
const SWITCHES = table("Switches on the mic").map((r) => ({
  mic: r.Mic,
  sw: { id: r.Id, label: r.Switch, does: list(r.Does) as Tag[], advice: r.Advice } as MicSwitch,
}));

/** MOVES are the starting EQ moves, from the presets page. */
const MOVES = table("Moves").map((r) => ({
  profile: r.Instrument,
  source: r.Source,
  move: { f: num(r.Freq), g: num(r.Gain), q: num(r.Q), tag: r.Tag as Tag, why: r.Why } as Move,
}));

/** SOURCE_MICS are the mics and DIs known, from the presets page ("Mics and DIs"). */
export const SOURCE_MICS: SourceMic[] = table("Mics and DIs").map((r) => ({
  id: r.Id,
  name: r.Mic,
  type: r.Type as MicType,
  phantom: yes(r["48 V"]),
  gain: num(r["Start gain"]),
  does: list(r["Already does"]) as Tag[],
  switches: SWITCHES.filter((x) => x.mic === r.Id).map((x) => x.sw),
  moves: Object.fromEntries(
    [...new Set(MOVES.filter((x) => x.source === r.Id).map((x) => x.profile))].map((p) => [p, MOVES.filter((x) => x.source === r.Id && x.profile === p).map((x) => x.move)]),
  ),
  note: r.Note,
  url: r.Source,
}));

export const sourceMicById = (id: string | undefined) => SOURCE_MICS.find((m) => m.id === id);

/** COMMON lists the mics offered first for each instrument, most used first ("Most used mics"). */
export const COMMON: Record<string, string[]> = Object.fromEntries(table("Most used mics").map((r) => [r.Instrument, list(r.Mics)]));

/** micChoices is the mics to offer for an instrument: the common ones first, then the rest. */
export function micChoices(profile: string): { common: SourceMic[]; others: SourceMic[] } {
  const ids = COMMON[profile] ?? [];
  return {
    common: ids.map((id) => sourceMicById(id)!).filter(Boolean),
    others: SOURCE_MICS.filter((m) => !ids.includes(m.id)),
  };
}

/** A starting EQ move on a channel, and what it is for. */
export interface Move {
  f: number;
  g: number;
  q: number;
  tag: Tag;
  why: string;
}

interface SourceEq {
  /** low cut, Hz */
  lowcut: number;
  /** high cut, Hz, 0 for none */
  highcut?: number;
  moves: Move[];
  /** for a DI rather than a mic */
  di?: { lowcut: number; highcut?: number; moves: Move[] };
}

/** SOURCE_EQ is each instrument's starting EQ, for a mic and for a DI ("Filters" and "Moves"). */
export const SOURCE_EQ: Record<string, SourceEq> = Object.fromEntries(
  table("Instruments").map((r) => {
    const eqOf = (source: string): SourceEq | undefined => {
      const f = table("Filters").find((x) => x.Instrument === r.Id && x.Source === source);
      if (!f) return undefined;
      return { lowcut: num(f["Low cut"]), highcut: num(f["High cut"]), moves: MOVES.filter((x) => x.profile === r.Id && x.source === source).map((x) => x.move) };
    };
    const mic = eqOf("mic") ?? { lowcut: 0, moves: [] };
    return [r.Id, { ...mic, di: eqOf("di") }];
  }),
);

export interface Gate {
  thr: number;
  range: number;
  attack: number;
  hold: number;
  release: number;
  /** the key filter: what the gate listens to */
  key?: { type: string; f: number };
}

export interface Comp {
  ratio: string;
  thr: number;
  attack: number;
  release: number;
  det: "PEAK" | "RMS";
  knee: number;
}

/** What the wizard proposes for one channel. */
export interface Preset {
  phantom: boolean | null;
  gain: number | null;
  lowcut: number;
  highcut: number;
  invert: boolean;
  /** the moves kept */
  eq: Move[];
  /** the moves dropped, and why */
  dropped: { move: Move; by: string }[];
  /** what to set on the mic itself */
  onMic: string[];
  gate: Gate | null;
  comp: Comp | null;
  /** why the dynamics are what they are */
  notes: string[];
}

/** A chosen channel on the stage. */
export interface StageChannel {
  strip: string;
  name: string;
  profile: string;
  mic?: string;
  /** switches set on the mic */
  switches?: string[];
}

/** COMPS are the compressors by id ("Compressors"). */
export const COMPS: Record<string, Comp> = Object.fromEntries(
  table("Compressors").map((r) => [
    r.Id,
    { ratio: r.Ratio, thr: num(r.Threshold), attack: num(r.Attack), release: num(r.Release), det: r.Detector as Comp["det"], knee: num(r.Knee) },
  ]),
);

/** GATES are the gates by id ("Gates"). */
export const GATES: Record<string, Gate> = Object.fromEntries(
  table("Gates").map((r) => [
    r.Id,
    {
      thr: num(r.Threshold),
      range: num(r.Range),
      attack: num(r.Attack),
      hold: num(r.Hold),
      release: num(r.Release),
      ...(r["Key filter"] && r["Key freq"] ? { key: { type: r["Key filter"], f: num(r["Key freq"]) } } : {}),
    },
  ]),
);

/** DYNAMICS is each instrument's gate and compressor, and why ("Per instrument"). */
const DYNAMICS = new Map(table("Per instrument").map((r) => [r.Instrument, { gate: GATES[r.Gate] ?? null, comp: COMPS[r.Compressor] ?? null, why: r.Why }]));

/** TOMS are each tom's gate key and low cut, from the smallest to the floor ("Toms, from the smallest to the floor"). */
const TOMS = table("Toms, from the smallest to the floor").map((r) => ({ key: num(r["Key freq"]), lowcut: num(r["Low cut"]) }));

/** tomPlace is a tom's row: the first for one tom, the last for the floor tom, in order between. */
function tomPlace(k: number, count: number) {
  if (count > 1 && k === count - 1) return TOMS[TOMS.length - 1];
  return TOMS[Math.min(k, TOMS.length - 2)];
}

/** tomKeys gives each tom a key filter on its fundamental, from the smallest to the floor tom. */
export function tomKeys(count: number): number[] {
  return Array.from({ length: count }, (_, k) => tomPlace(k, count).key);
}

const inside = (c: StageChannel) => sourceMicById(c.mic)?.type === "boundary" || /\bin\b|inside|dedans|int/i.test(c.name);

/**
 * bassGroup tells whether the bass comes on several channels (a DI and an
 * amp mic): then it is compressed once, on a bus fed by both.
 */
export function bassGroup(stage: StageChannel[]): StageChannel[] {
  const bass = stage.filter((c) => c.profile === "bass");
  return bass.length > 1 ? bass : [];
}

/**
 * presetFor is the starting point for one channel, in the context of the
 * whole stage: which kick is compressed, which key each tom's gate gets,
 * whether the bass is compressed as a group.
 */
export function presetFor(c: StageChannel, stage: StageChannel[]): Preset {
  const mic = sourceMicById(c.mic);
  const src = SOURCE_EQ[c.profile] ?? SOURCE_EQ.other;
  const eqs = mic?.type === "di" && src.di ? src.di : src;
  const set = new Set(c.switches ?? []);
  const switched = (mic?.switches ?? []).filter((s) => set.has(s.id));
  const unset = (mic?.switches ?? []).filter((s) => !set.has(s.id));
  const eq: Move[] = [];
  const dropped: { move: Move; by: string }[] = [];
  const onMic: string[] = [];
  for (const mv of [...eqs.moves, ...(mic?.moves?.[c.profile] ?? [])]) {
    if (mic?.does.includes(mv.tag)) {
      dropped.push({ move: mv, by: `the ${mic.name} does it` });
      continue;
    }
    const sw = switched.find((s) => s.does.includes(mv.tag));
    if (sw) {
      dropped.push({ move: mv, by: sw.advice });
      continue;
    }
    const could = unset.find((s) => s.does.includes(mv.tag));
    if (could) {
      dropped.push({ move: mv, by: could.advice });
      onMic.push(`${could.label.replace(/ (on|set)( \(.*\))?$/, "")}: ${could.advice}`);
      continue;
    }
    eq.push(mv);
  }
  for (const s of unset) if (!onMic.some((t) => t.startsWith(s.label.replace(/ (on|set)( \(.*\))?$/, "")))) onMic.push(`${s.label.replace(/ (on|set)( \(.*\))?$/, "")}: ${s.advice}`);

  let lowcut = eqs.lowcut;
  const group = bassGroup(stage);
  const notes: string[] = [];
  if (c.profile === "bass" && group.length && mic?.type !== "di" && group.some((g) => sourceMicById(g.mic)?.type === "di")) {
    lowcut = 80;
    notes.push("The DI carries the low end: the amp mic's low cut goes up to 80 Hz.");
  }

  const dyn = DYNAMICS.get(c.profile);
  let gate: Gate | null = dyn?.gate ?? null;
  let comp: Comp | null = dyn?.comp ?? null;
  if (c.profile === "kick") {
    const kicks = stage.filter((k) => k.profile === "kick");
    const main = kicks.find(inside) ?? kicks[0];
    if (kicks.length > 1 && main?.strip !== c.strip) {
      comp = null;
      notes.push("One kick mic is compressed, the one inside: two compressors on one drum fight each other.");
    }
  }
  if (c.profile === "toms" && gate) {
    const toms = stage.filter((t) => t.profile === "toms");
    const place = tomPlace(Math.max(0, toms.findIndex((t) => t.strip === c.strip)), toms.length);
    gate = { ...gate, key: { type: gate.key?.type ?? "2.0", f: place.key } };
    lowcut = place.lowcut || lowcut;
    notes.push(`The key is about ${place.key} Hz: tune it by ear to the tom.`);
  }
  if (c.profile === "bass" && group.length) {
    comp = null;
    notes.push("Compressed once, on the bass group bus, not on each channel.");
  }
  if (dyn?.why) notes.push(dyn.why);
  if (!dyn) notes.push("No dynamics: nothing to hold.");

  return {
    phantom: mic ? mic.phantom : null,
    gain: mic ? mic.gain : null,
    lowcut,
    highcut: eqs.highcut ?? 0,
    invert: c.profile === "snarebot",
    eq,
    dropped,
    onMic,
    gate,
    comp,
    notes,
  };
}

/** A bus of the stage, by its name. */
export interface StageBus {
  path: string;
  name: string;
}

export type BusRole = "iem" | "drums" | "bass" | "other";

const BUSES = table("Buses").map((r) => ({ role: r.Role as BusRole, match: matcher(list(r.Contains), list(r.Words)), comp: r.Compressor }));

/** busRole tells an in-ear mix, the drum bus and the bass group from their names ("Buses"). */
export function busRole(name: string): BusRole {
  return BUSES.find((b) => b.match(name))?.role ?? "other";
}

/** busPreset is the dynamics of a bus: a limiter alone on an in-ear mix, the glue of the drums, the bass group's one compressor. */
export function busPreset(role: BusRole): Comp | null {
  return COMPS[BUSES.find((b) => b.role === role)?.comp ?? ""] ?? null;
}

/** A finding of the stage check. */
export interface Finding {
  path: string;
  what: string;
  fix: string;
}

/** Console reads a parameter's value as shown in a scene file: "ON", "4.0", "-20.0". */
export type Read = (addr: string) => string | undefined;

const on = (v: string | undefined) => v === "ON" || v === "1";

/**
 * checkStage reads the console's dynamics against the stage rules and says
 * what breaks them. Thresholds are left alone: they are set at the soundcheck.
 */
export function checkStage(read: Read, stage: StageChannel[], buses: StageBus[]): Finding[] {
  const out: Finding[] = [];
  const group = bassGroup(stage);
  for (const c of stage) {
    const p = presetFor(c, stage);
    const comp = on(read(`${c.strip}/dyn/on`));
    const gate = on(read(`${c.strip}/gate/on`));
    if (comp && !p.comp && ["kick", "toms", "hihat", "overheads", "eguitar", "snarebot"].includes(c.profile))
      out.push({
        path: c.strip,
        what: `${c.name} is compressed`,
        fix: c.profile === "kick" ? "compress one kick mic only, the one inside" : "leave it uncompressed: stacked compressors fight each other",
      });
    if (comp && !p.comp && c.profile === "bass" && group.length)
      out.push({ path: c.strip, what: `${c.name} is compressed on its own`, fix: "compress the bass once, on a bus fed by the DI and the amp mic" });
    if (gate && c.profile === "snare") out.push({ path: c.strip, what: `${c.name} is gated`, fix: "no gate on the snare: the hi-hat bleed makes it chatter" });
    if (gate && p.gate?.key && !on(read(`${c.strip}/gate/filter/on`)))
      out.push({ path: c.strip, what: `${c.name}'s gate listens to everything`, fix: `key filter on (${p.gate.key.type === "HC12" ? "below" : "around"} ${p.gate.key.f} Hz) so the other drums do not open it` });
    if (gate && ["vocal", "backing", "hihat", "overheads", "bass", "eguitar", "aguitar"].includes(c.profile))
      out.push({ path: c.strip, what: `${c.name} is gated`, fix: "no gate on it" });
  }
  for (const b of buses) {
    const role = busRole(b.name);
    if (role !== "iem") continue;
    const r = Number(read(`${b.path}/dyn/ratio`));
    const thr = Number(read(`${b.path}/dyn/thr`));
    if (!on(read(`${b.path}/dyn/on`))) out.push({ path: b.path, what: `${b.name} has no limiter`, fix: "a safety limiter: ratio 100, threshold just under clipping" });
    else if (!(r >= 20) || thr < -6) out.push({ path: b.path, what: `${b.name}'s limiter compresses the mix`, fix: "a limiter only protects: ratio 20 to 100, threshold −3 dB" });
  }
  if (group.length && !buses.some((b) => busRole(b.name) === "bass" && on(read(`${b.path}/dyn/on`))))
    out.push({ path: group[0].strip, what: "The bass has no group compressor", fix: "route the DI and the amp mic to a bus named Bass, and compress there" });
  return out;
}

const micFromName = guesser(table("Recognising the mic from the channel name"), "Mic");

/** guessMic guesses the mic from a channel's name ("Kick In 91A" → Beta 91A), or undefined. */
export function guessMic(name: string): string | undefined {
  return micFromName(name);
}
