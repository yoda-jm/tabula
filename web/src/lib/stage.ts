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

export const SOURCE_MICS: SourceMic[] = [
  {
    id: "beta91a",
    name: "Shure Beta 91A",
    type: "boundary",
    phantom: true,
    gain: 20,
    does: [],
    switches: [
      {
        id: "contour",
        label: "Contour switch on (−7 dB at 400 Hz)",
        does: ["scoop", "click"],
        advice: "the contour switch on the mic does it",
      },
    ],
    note: "Inside the kick, on the pillow. Built-in preamp: phantom required, hot output.",
    url: "https://www.shure.com/en-GB/products/microphones/beta_91a",
  },
  {
    id: "beta52a",
    name: "Shure Beta 52A",
    type: "dynamic",
    phantom: false,
    gain: 30,
    does: ["click"],
    note: "Kick, a presence peak around 4 kHz for the beater.",
    url: "https://www.shure.com/en-US/products/microphones/beta_52a",
  },
  {
    id: "d6",
    name: "Audix D6",
    type: "dynamic",
    phantom: false,
    gain: 30,
    does: ["weight", "scoop", "click"],
    note: "Voiced for the kick: deep lows, scooped mids, attack. Almost no EQ.",
    url: "https://audixusa.com/cdn/shop/files/D6_V3_1221.pdf",
  },
  {
    id: "sm57",
    name: "Shure SM57",
    type: "dynamic",
    phantom: false,
    gain: 32,
    does: ["presence"],
    moves: { eguitar: [{ f: 350, g: -2, q: 2, tag: "proximity", why: "proximity build-up, close to the grille" }] },
    note: "A presence rise in the upper mids; proximity effect close up.",
    url: "https://www.shure.com/es-MX/articulos/whats-the-difference-between-shures-sm57-and-beta57",
  },
  {
    id: "beta56a",
    name: "Shure Beta 56A",
    type: "dynamic",
    phantom: false,
    gain: 30,
    does: ["presence"],
    note: "Supercardioid, a presence rise for drums; aim its back at the hi-hat.",
    url: "https://www.fullcompass.com/common/files/469-ShureBeta56SpecSheet.pdf",
  },
  {
    id: "e604",
    name: "Sennheiser e604",
    type: "dynamic",
    phantom: false,
    gain: 28,
    does: [],
    note: "Clip-on, fairly neutral, fast: toms and snare bottom.",
    url: "https://www.sennheiser.com/en-au/catalog/products/microphones/e-604",
  },
  {
    id: "md421",
    name: "Sennheiser MD 421",
    type: "dynamic",
    phantom: false,
    gain: 28,
    does: [],
    switches: [{ id: "rolloff", label: "Bass roll-off set", does: ["mud"], advice: "the bass roll-off switch on the mic does it" }],
    note: "Toms, bass and guitar amps; a five-position bass roll-off.",
    url: "https://www.sennheiser.com/en-us/catalog/products/microphones/md-421-ii",
  },
  {
    id: "sm81",
    name: "Shure SM81",
    type: "condenser",
    phantom: true,
    gain: 22,
    does: [],
    note: "Small condenser, flat: hi-hat, overheads, acoustic guitar.",
    url: "https://www.shure.com/en-US/products/microphones/sm81",
  },
  {
    id: "sm137",
    name: "Shure SM137",
    type: "condenser",
    phantom: true,
    gain: 20,
    does: [],
    note: "Small condenser, very flat, soft top.",
    url: "https://www.sweetwater.com/store/detail/SM137",
  },
  {
    id: "nt5",
    name: "Rode NT5",
    type: "condenser",
    phantom: true,
    gain: 25,
    does: [],
    note: "Small condenser, flat; usually a pair.",
    url: "https://edge.rode.com//pdf/products/79/NT5_Datasheet_FA.pdf",
  },
  {
    id: "m88",
    name: "Beyerdynamic M 88 TG",
    type: "dynamic",
    phantom: false,
    gain: 28,
    does: [],
    note: "Hypercardioid, very extended lows: bass amp, kick.",
    url: "https://www.fullcompass.com/common/files/2195-M88TGTechSpecs.pdf",
  },
  {
    id: "e906",
    name: "Sennheiser e906",
    type: "dynamic",
    phantom: false,
    gain: 30,
    does: [],
    switches: [{ id: "presence", label: "Presence filter set", does: ["presence"], advice: "the three-position presence filter on the mic does it" }],
    note: "Flat against the grille. Set its presence filter before any console EQ.",
    url: "https://www.sennheiser.com/en-us/catalog/products/microphones/e-906",
  },
  {
    id: "sm58",
    name: "Shure SM58",
    type: "dynamic",
    phantom: false,
    gain: 40,
    does: ["presence"],
    note: "Brightened mids and a bass roll-off for the voice.",
    url: "https://www.shure.com/en-US/products/microphones/sm58",
  },
  {
    id: "beta58a",
    name: "Shure Beta 58A",
    type: "dynamic",
    phantom: false,
    gain: 38,
    does: ["presence"],
    note: "Supercardioid, bright mids, lows rolled off against proximity.",
    url: "https://recordinghacks.com/microphones/shure/beta-58a",
  },
  {
    id: "e935",
    name: "Sennheiser e935",
    type: "dynamic",
    phantom: false,
    gain: 38,
    does: ["presence"],
    note: "Cardioid, a presence rise.",
    url: "https://www.sennheiser.com/en-us/catalog/products/microphones/e-935",
  },
  {
    id: "e945",
    name: "Sennheiser e945",
    type: "dynamic",
    phantom: false,
    gain: 38,
    does: ["presence"],
    note: "Supercardioid, a presence rise.",
    url: "https://www.sennheiser.com/en-us/catalog/products/microphones/e-945",
  },
  {
    id: "di-active",
    name: "Active DI (BSS AR-133, Countryman 85…)",
    type: "di",
    phantom: true,
    gain: 15,
    does: [],
    switches: [{ id: "pad", label: "Pad set", does: [], advice: "pad 0 dB on a passive bass, −20 or −40 dB from an amp's output" }],
    note: "Phantom or battery. Set the pad for the source.",
    url: "https://www.fullcompass.com/prod/035141-bss-audio-ar133-ar-133",
  },
  {
    id: "di-passive",
    name: "Passive DI (Radial JDI…)",
    type: "di",
    phantom: false,
    gain: 30,
    does: [],
    note: "No phantom needed; more gain than an active DI.",
    url: "https://www.radialeng.com/product/jdi",
  },
];

export const sourceMicById = (id: string | undefined) => SOURCE_MICS.find((m) => m.id === id);

/**
 * COMMON lists the mics offered first for each instrument: the most used
 * ones in a survey of live engineers (ControlGeek, 2014), then other
 * common choices.
 */
export const COMMON: Record<string, string[]> = {
  kick: ["beta91a", "beta52a", "d6", "m88"],
  snare: ["sm57", "beta56a", "e604"],
  snarebot: ["sm57", "e604"],
  toms: ["e604", "md421", "beta56a", "sm57"],
  hihat: ["sm81", "sm137", "nt5"],
  overheads: ["sm81", "nt5", "sm137"],
  bass: ["di-active", "di-passive", "sm57", "md421", "m88"],
  eguitar: ["sm57", "e906", "md421"],
  aguitar: ["di-active", "sm81", "sm57"],
  vocal: ["sm58", "beta58a", "e935", "e945"],
  backing: ["sm58", "beta58a", "e935", "e945"],
  keys: ["di-active", "di-passive"],
  percussion: ["sm57", "sm81", "e604"],
  other: [],
};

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

const m = (f: number, g: number, q: number, tag: Tag, why: string): Move => ({ f, g, q, tag, why });

/**
 * SOURCE_EQ is the gentle starting EQ of each instrument (±3 dB at most):
 * what engineers commonly do, each move tagged with what it does so that a
 * mic or a switch that already does it drops it.
 */
export const SOURCE_EQ: Record<string, SourceEq> = {
  kick: { lowcut: 30, moves: [m(60, 2, 1, "weight", "weight"), m(400, -3, 1.4, "scoop", "boxiness"), m(4000, 2, 1.4, "click", "the beater's click")] },
  snare: { lowcut: 90, moves: [m(200, 2, 1.4, "body", "body"), m(450, -2, 2, "box", "boxiness"), m(5000, 2, 1.4, "presence", "crack")] },
  snarebot: { lowcut: 150, moves: [m(400, -3, 1.4, "box", "boxiness"), m(5500, 2, 1.4, "snares", "the snares")] },
  toms: { lowcut: 80, moves: [m(400, -3, 1.4, "box", "boxiness"), m(4000, 2, 1.4, "attack", "attack")] },
  hihat: { lowcut: 250, moves: [m(1000, -2, 2, "clang", "clang")] },
  overheads: { lowcut: 170, moves: [m(400, -2, 1.4, "mud", "mud")] },
  bass: {
    lowcut: 40,
    moves: [m(250, -2, 1.4, "mud", "mud")],
    di: { lowcut: 35, highcut: 7000, moves: [m(300, -2, 1.4, "mud", "mud"), m(1800, 2, 1.4, "definition", "definition")] },
  },
  eguitar: { lowcut: 90, highcut: 9000, moves: [] },
  aguitar: { lowcut: 80, moves: [m(200, -2, 1.4, "boom", "the body's boom")], di: { lowcut: 80, moves: [m(200, -2, 1.4, "boom", "the body's boom")] } },
  vocal: { lowcut: 100, moves: [m(280, -2, 1.4, "proximity", "proximity"), m(3000, 2, 1.4, "presence", "presence")] },
  backing: { lowcut: 120, moves: [m(280, -2, 1.4, "proximity", "proximity"), m(3000, 2, 1.4, "presence", "presence")] },
  keys: { lowcut: 40, moves: [] },
  percussion: { lowcut: 0, moves: [] },
  other: { lowcut: 0, moves: [] },
};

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

export const KICK_GATE: Gate = { thr: -30, range: 30, attack: 0, hold: 30, release: 120, key: { type: "HC12", f: 100 } };
export const TOM_GATE: Gate = { thr: -35, range: 15, attack: 0, hold: 50, release: 300 };
export const KICK_COMP: Comp = { ratio: "4.0", thr: -20, attack: 25, release: 70, det: "PEAK", knee: 1 };
export const SNARE_COMP: Comp = { ratio: "3.0", thr: -20, attack: 12, release: 90, det: "PEAK", knee: 1 };
export const BASS_COMP: Comp = { ratio: "4.0", thr: -20, attack: 30, release: 180, det: "RMS", knee: 2 };
export const VOCAL_COMP: Comp = { ratio: "3.0", thr: -20, attack: 7, release: 120, det: "RMS", knee: 2 };
export const BACKING_COMP: Comp = { ratio: "2.0", thr: -20, attack: 10, release: 150, det: "RMS", knee: 2 };
export const ACOUSTIC_COMP: Comp = { ratio: "2.0", thr: -20, attack: 15, release: 150, det: "RMS", knee: 2 };
export const DRUM_BUS_COMP: Comp = { ratio: "2.0", thr: -15, attack: 30, release: 150, det: "RMS", knee: 2 };
export const IEM_LIMITER: Comp = { ratio: "100", thr: -3, attack: 0, release: 50, det: "PEAK", knee: 0 };

/** tomKeys gives each tom a key filter on its fundamental, from the smallest to the floor tom. */
export function tomKeys(count: number): number[] {
  if (count <= 0) return [];
  if (count === 1) return [120];
  const out = [150, 120, 100, 90].slice(0, count - 1);
  return [...out, 90];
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

  let gate: Gate | null = null;
  let comp: Comp | null = null;
  switch (c.profile) {
    case "kick": {
      gate = KICK_GATE;
      const kicks = stage.filter((k) => k.profile === "kick");
      const main = kicks.find(inside) ?? kicks[0];
      if (kicks.length < 2 || main?.strip === c.strip) comp = KICK_COMP;
      else notes.push("One kick mic is compressed, the one inside: two compressors on one drum fight each other.");
      notes.push("Gate keyed below 100 Hz, so the snare and the toms do not open it.");
      break;
    }
    case "snare":
      comp = SNARE_COMP;
      notes.push("No gate: the hi-hat bleed makes a snare gate chatter. A slow attack keeps the crack.");
      break;
    case "toms": {
      const toms = stage.filter((t) => t.profile === "toms");
      const f = tomKeys(toms.length)[toms.findIndex((t) => t.strip === c.strip)] ?? 100;
      gate = { ...TOM_GATE, key: { type: "2.0", f } };
      const k = toms.findIndex((t) => t.strip === c.strip);
      lowcut = k === toms.length - 1 && toms.length > 1 ? 60 : k === 0 ? 80 : 70;
      notes.push(`Gate keyed on the tom's fundamental (about ${f} Hz, tune it by ear), so the snare and the cymbals do not open it. No compressor: the gate and the drum bus are enough.`);
      break;
    }
    case "bass":
      if (group.length) notes.push("Compressed once, on the bass group bus, not on each channel.");
      else comp = BASS_COMP;
      break;
    case "vocal":
      comp = VOCAL_COMP;
      notes.push("No gate on a voice.");
      break;
    case "backing":
      comp = BACKING_COMP;
      break;
    case "aguitar":
      comp = ACOUSTIC_COMP;
      break;
    default:
      notes.push("No dynamics: " + (c.profile === "eguitar" ? "the amp compresses already." : "nothing to hold."));
  }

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

/** busRole tells an in-ear mix, the drum bus and the bass group from their names. */
export function busRole(name: string): BusRole {
  const n = name.toLowerCase();
  if (/\biem\b|in-?ear|\bear\b|ears/.test(n)) return "iem";
  if (/drum|batt|\bkit\b|\bdrm\b/.test(n)) return "drums";
  if (/bass|basse/.test(n)) return "bass";
  return "other";
}

/** busPreset is the dynamics of a bus: a limiter alone on an in-ear mix, the glue of the drums, the bass group's one compressor. */
export function busPreset(role: BusRole): Comp | null {
  return role === "iem" ? IEM_LIMITER : role === "drums" ? DRUM_BUS_COMP : role === "bass" ? BASS_COMP : null;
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

const MIC_GUESSES: [RegExp, string][] = [
  [/91a?\b/, "beta91a"],
  [/52a?\b/, "beta52a"],
  [/\bd6\b/, "d6"],
  [/56a?\b/, "beta56a"],
  [/\b(sm)?57\b/, "sm57"],
  [/\be?604\b/, "e604"],
  [/\b(md)?421\b/, "md421"],
  [/\bsm81\b|\b81\b/, "sm81"],
  [/\b(sm)?137\b/, "sm137"],
  [/\bnt5\b/, "nt5"],
  [/\bm ?88\b/, "m88"],
  [/\be?906\b/, "e906"],
  [/beta ?58|b58/, "beta58a"],
  [/\b(sm)?58\b/, "sm58"],
  [/\be?935\b/, "e935"],
  [/\be?945\b/, "e945"],
  [/ar-?133|\b133\b/, "di-active"],
  [/\bjdi\b/, "di-passive"],
  [/\bdi\b/, "di-active"],
];

/** guessMic guesses the mic from a channel's name ("Kick In 91A" → Beta 91A), or undefined. */
export function guessMic(name: string): string | undefined {
  const n = name.toLowerCase();
  return MIC_GUESSES.find(([re]) => re.test(n))?.[1];
}
