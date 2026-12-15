// The guided soundcheck: an assistant that takes the engineer (or a
// trainee) through a soundcheck. Each chosen channel gets an instrument
// profile, the steps to do are ticked, then one screen per step and per
// channel, each with what to do, why, and for some a live measure (signal
// found, peaks against the profile's target). It only proposes: every
// change to the console is a click, armed and undoable like any other.
//
// The steps, their order and the numbers come from published practice
// (docs/gui.md, "Soundcheck", lists the sources).

/** A step of the soundcheck. */
export type StepId = "prep" | "linecheck" | "foh" | "ringfoh" | "ringout" | "ringall" | "gain" | "lowcut" | "eq" | "dynamics" | "monitors" | "band" | "save";

export interface Step {
  id: StepId;
  label: string;
  /** channel: one screen per channel; mic: one per vocal mic; global: one screen */
  scope: "channel" | "mic" | "global";
  /** what the screen asks for, in one sentence (a channel step adds the profile's own words) */
  todo: string;
  /** why the step exists, for the "Why?" panel */
  why: string;
}

/** STEPS in the order of a real soundcheck: line check first, the empty room, then each instrument, then monitors and the band. */
export const STEPS: Step[] = [
  {
    id: "prep",
    label: "Starting points",
    scope: "global",
    todo: "From each channel's instrument and mic: phantom, starting gain, low cut, a gentle EQ that only adds what the mic does not already do, and the dynamics of the whole stage. Check, then apply.",
    why: "A mic voiced for its source needs little EQ: a D6 is shaped for the kick, a Beta 91A's contour switch already scoops 400 Hz (Audix, Shure), so the console adds only what the mic does not. Dynamics are thought for the stage, not channel by channel: one compressor per source rather than stacked ones, the bass compressed once as a group when a DI and an amp mic carry it, gates keyed so the other drums do not open them, no gate on the snare, a limiter alone on the in-ears (Sound On Sound, Sweetwater). Thresholds are set at the soundcheck, on the real sound.",
  },
  {
    id: "linecheck",
    label: "Line check",
    scope: "channel",
    todo: "Get a sound into the channel: scratch or speak into the mic, play a note on a DI.",
    why: "Every line is proven before anyone plays: a dead cable or two crossed channels found now costs a minute, found with the band on stage it costs the soundcheck.",
  },
  {
    id: "foh",
    label: "Front of house",
    scope: "global",
    todo: "A first EQ of the PA on pink noise, with a mic in the room, then a reference track you know well, walking the room: front, back, both sides.",
    why: "Pink noise measured at a few places shows what the PA and the room add, and a measurement mic hears it as it is (a vocal mic only roughly, between 150 Hz and 8 kHz). The ears finish: a well-known track with a natural voice, looped while walking, tells what the measure cannot (Mix, Yamaha, Rational Acoustics).",
  },
  {
    id: "ringfoh",
    label: "Ring out the PA",
    scope: "mic",
    todo: "The mic where the singer will stand, its gain at show level (your voice where the singer stands, at their distance and as loud as they will sing, its peaks on the target): raise it in the PA until it just rings, cut that frequency on the mic's own EQ, and again.",
    why: "Each vocal mic is rung out on its own, the mains first, then the monitors (Yamaha, QSC). The gain is set first because feedback depends on the whole loop's gain, the headamp included (Sound On Sound, QSC). A ring on one mic is cut on that mic's channel, so the other sources keep it; only a frequency that rings on every vocal mic goes to the main EQ (FOH magazine, Sound Design Live).",
  },
  {
    id: "ringout",
    label: "Ring out the monitors",
    scope: "mic",
    todo: "The same mic in front of its wedge, the wedge in the mic's null: raise the wedge slowly (or bring the mic closer to it), cut the ringing frequency on the wedge's EQ, two or three times.",
    why: "Each wedge is rung out with the vocal mic in front of it, before the musicians arrive (SoundGirls, Yamaha). The cut goes on the wedge's output EQ, as it rings through that wedge whatever the source (Yamaha, SoundGirls). Stop when several frequencies ring at once, keeping 6 to 10 dB of margin (QSC, ProSoundWeb).",
  },
  {
    id: "ringall",
    label: "All mics open",
    scope: "global",
    todo: "Every vocal mic open together, at its level, in the PA and the wedges: nothing must ring. If it does, lower the master a few dB rather than cutting more.",
    why: "Every doubling of the open mics takes about 3 dB of gain before feedback (Shure). Mics rung out one by one are checked together, then a few dB of fader are kept in hand (Sound On Sound).",
  },
  {
    id: "gain",
    label: "Gain with the musician",
    scope: "channel",
    todo: "The musician plays at show level for 30 to 60 seconds: bring the peaks to the target. A vocal mic's gain was set at its ring-out: only fine-tune it here.",
    why: "The headamp sets the level everything after it works with. 10 to 15 dB between the loudest peaks and clipping is the usual margin (ProSoundWeb); the gain is set before the monitors because it moves every pre-fader send. A vocal mic's gain is set first, at show level (the engineer's voice as loud as the singer, at their place), before its ring-out (QSC, Yamaha): here the singer only confirms it, and a move of more than 3 dB calls for ringing it out again (Carvin, soundtech).",
  },
  {
    id: "lowcut",
    label: "Low cut",
    scope: "channel",
    todo: "Set the low cut as the profile suggests: raise it until the sound thins, then back off a little.",
    why: "What a mic picks up below its instrument (stage rumble, handling, the other instruments) only muddies the mix and feeds back. Vocals, guitars, snare and cymbals take one; kick, toms and bass do not (Yamaha).",
  },
  {
    id: "eq",
    label: "EQ",
    scope: "channel",
    todo: "Listen to the channel alone, then in the mix: cut what is too much before boosting anything.",
    why: "Cutting first keeps headroom and gain before feedback. One band at a time, and the change checked with the EQ bypassed.",
  },
  {
    id: "dynamics",
    label: "Dynamics",
    scope: "channel",
    todo: "Gate and compressor only if the instrument needs them, as the profile says.",
    why: "A gate keeps a drum mic from the rest of the kit, a compressor holds a voice that goes from a whisper to a shout. Neither is needed everywhere.",
  },
  {
    id: "monitors",
    label: "Musicians' monitors",
    scope: "global",
    todo: "Each musician asks for their mix: voice first, then what they play with. The In-ears page lets them do it on their phone.",
    why: "Monitor mixes come after the gains: a gain changed later moves every pre-fader send with it.",
  },
  {
    id: "band",
    label: "Whole band",
    scope: "global",
    todo: "The band plays a full song: balance the mix, and record it for a virtual soundcheck later.",
    why: "Instruments alone never sound like the band together. A recorded song lets you work on the mix later without the band (Record page, virtual soundcheck).",
  },
  {
    id: "save",
    label: "Save",
    scope: "global",
    todo: "Save the console as a scene, and keep the soundcheck report.",
    why: "A saved scene is the base to come back to during the show, and the next time with this band (Yamaha).",
  },
];

export const stepById = (id: StepId) => STEPS.find((s) => s.id === id)!;

/** A preset: a set of steps, and whether the "Why?" panel opens by itself. */
export interface Preset {
  id: "quick" | "full" | "learn";
  label: string;
  steps: StepId[];
  explain: boolean;
  text: string;
}

export const PRESETS: Preset[] = [
  { id: "quick", label: "Quick baseline", steps: ["prep", "linecheck", "gain", "lowcut", "save"], explain: false, text: "A clean console in a few minutes." },
  { id: "full", label: "Full soundcheck", steps: STEPS.map((s) => s.id), explain: false, text: "Every step." },
  { id: "learn", label: "Learning", steps: STEPS.map((s) => s.id), explain: true, text: "Every step, each explained." },
];

/** An instrument profile: what the help of each step says and aims at for the channel. */
export interface Profile {
  id: string;
  label: string;
  /** the loudest peak aimed at by the gain, in dBFS */
  peak: number;
  /** the suggested low cut in Hz, or 0 for none */
  lowcut: number;
  linecheck: string;
  gain: string;
  eq: string;
  dynamics: string;
}

/**
 * PROFILES are starting points, not rules. Peaks: 12 dB under clipping, 15
 * for what grows louder at the show or varies (voices, overheads), within
 * the 10 to 15 dB of ProSoundWeb. Low cut on or off as Yamaha advises per
 * instrument; the frequencies are where to start raising it from.
 */
export const PROFILES: Profile[] = [
  {
    id: "vocal",
    label: "Lead vocal",
    peak: -15,
    lowcut: 100,
    linecheck: "Speak into the mic, close.",
    gain: "Ask for the loudest chorus at full voice: singers sing louder at the show.",
    eq: "Look at 200-400 Hz if it sounds boxy and around 2.5 kHz if it is harsh; boosting 2-3 kHz makes a voice harsh fast.",
    dynamics: "A compressor holds the voice steady; no gate.",
  },
  {
    id: "backing",
    label: "Backing vocal",
    peak: -15,
    lowcut: 120,
    linecheck: "Speak into the mic, close.",
    gain: "Ask for the loudest harmony, sung as at the show.",
    eq: "Leave room for the lead: cut rather than boost.",
    dynamics: "A light compressor if the singer moves a lot; no gate.",
  },
  {
    id: "kick",
    label: "Kick",
    peak: -12,
    lowcut: 0,
    linecheck: "A few hits on the kick.",
    gain: "Steady hits at show strength: the peaks are far above the average, set on the peaks.",
    eq: "Mud is usually around 300-400 Hz; the beater's click sits higher.",
    dynamics: "A gate keeps the rest of the kit out of it.",
  },
  {
    id: "snarebot",
    label: "Snare bottom",
    peak: -15,
    lowcut: 150,
    linecheck: "A few hits on the snare.",
    gain: "Hits at show strength: the bottom mic hears the snares.",
    eq: "Only the snares: polarity inverted against the top mic.",
    dynamics: "None.",
  },
  {
    id: "snare",
    label: "Snare",
    peak: -12,
    lowcut: 80,
    linecheck: "A few hits on the snare.",
    gain: "Hits at show strength, rim shots included if the drummer plays them.",
    eq: "Ring and boxiness live in the mids: cut narrow where it rings.",
    dynamics: "A gate if the hi-hat bleeds in; a compressor is optional.",
  },
  {
    id: "toms",
    label: "Tom",
    peak: -12,
    lowcut: 0,
    linecheck: "A few hits on the tom.",
    gain: "Fills at show strength.",
    eq: "Cut the boxy low mids rather than boosting the attack.",
    dynamics: "A gate, set so it opens on every hit.",
  },
  {
    id: "hihat",
    label: "Hi-hat",
    peak: -15,
    lowcut: 200,
    linecheck: "A few strokes on the hi-hat.",
    gain: "A groove at show strength.",
    eq: "There is little below its low cut worth keeping.",
    dynamics: "None.",
  },
  {
    id: "overheads",
    label: "Overheads",
    peak: -15,
    lowcut: 120,
    linecheck: "A cymbal crash.",
    gain: "The whole kit at show strength: overheads hear everything.",
    eq: "Keep them natural: they are the picture of the kit.",
    dynamics: "None.",
  },
  {
    id: "percussion",
    label: "Percussion",
    peak: -12,
    lowcut: 0,
    linecheck: "A few hits.",
    gain: "The loudest pattern of the show.",
    eq: "Cut what rings; keep the body of a cajon or a djembe.",
    dynamics: "Usually none.",
  },
  {
    id: "bass",
    label: "Bass",
    peak: -12,
    lowcut: 0,
    linecheck: "A note, low.",
    gain: "Play the loudest part, slap included if any.",
    eq: "Keep the low end; mud sits around 200-300 Hz.",
    dynamics: "A compressor evens the notes out.",
  },
  {
    id: "eguitar",
    label: "Electric guitar",
    peak: -12,
    lowcut: 80,
    linecheck: "A chord.",
    gain: "The loudest sound of the show, solo or distortion.",
    eq: "Cut the boom of the amp rather than boosting the presence.",
    dynamics: "Usually none: the amp compresses already.",
  },
  {
    id: "aguitar",
    label: "Acoustic guitar",
    peak: -12,
    lowcut: 80,
    linecheck: "A chord.",
    gain: "Strummed at show strength.",
    eq: "The body's boom feeds back first: cut it narrow if it rings.",
    dynamics: "A light compressor if it is strummed and picked.",
  },
  {
    id: "keys",
    label: "Keys",
    peak: -12,
    lowcut: 40,
    linecheck: "A chord.",
    gain: "The loudest sound of the set (ask for the patch list).",
    eq: "Usually little: the sound is made by the player.",
    dynamics: "None, usually.",
  },
  {
    id: "other",
    label: "Other",
    peak: -12,
    lowcut: 0,
    linecheck: "A sound into the channel.",
    gain: "Play the loudest part of the show.",
    eq: "Cut what is too much before boosting anything.",
    dynamics: "Only if needed.",
  },
];

export const profileById = (id: string | undefined) => PROFILES.find((p) => p.id === id) ?? PROFILES.at(-1)!;

const GUESSES: [RegExp, string][] = [
  [/ch(oe|œ)ur|\bbv|backing|back voc|harmon/, "backing"],
  [/voix|vox|\bvx\b|voc|chant|lead|sing|\bmc\b|speech|parole/, "vocal"],
  [/kick|\bgc\b|grosse|\bbd\b|bass ?drum/, "kick"],
  [/(snare|caisse claire|\bcc\b|\bsn\b).*(bot|bt\b|\bbas\b|dessous|under)/, "snarebot"],
  [/snare|caisse claire|\bcc\b|\bsn\b|\bcaisse\b/, "snare"],
  [/tom|floor|\bft\b/, "toms"],
  [/\bhh\b|hat|charley|charleston/, "hihat"],
  [/\boh\b|overhead|cymb|ride/, "overheads"],
  [/basse|bass/, "bass"],
  [/acc|acou|\bagt\b|folk|nylon|uku/, "aguitar"],
  [/guit|gtr|\begt\b/, "eguitar"],
  [/key|clav|piano|synth|orgue|organ|kbd|rhodes/, "keys"],
  [/perc|cajon|djembe|bongo|conga|hang|shaker|tamb/, "percussion"],
];

/** isNamed tells a channel name worth choosing: not empty, not a dash. */
export const isNamed = (name: string) => /[\p{L}\p{N}]/u.test(name);

/** guessProfile guesses a channel's profile from its name ("Kick" → kick); "other" when nothing matches. */
export function guessProfile(name: string): string {
  const n = name.toLowerCase();
  if (!isNamed(n)) return "other";
  return GUESSES.find(([re]) => re.test(n))?.[1] ?? "other";
}

/** A screen of the run: a step, for one channel or for all. */
export interface Screen {
  step: StepId;
  /** the channel, e.g. /ch/01, for a channel step */
  strip?: string;
}

/** WITH_BAND are the steps done with the musicians; the others the engineer does alone, before they play. */
export const WITH_BAND: StepId[] = ["gain", "lowcut", "eq", "dynamics", "monitors", "band"];

/** crewOf says who is needed for a step: the engineer alone, or the band. */
export function crewOf(id: StepId): "alone" | "band" {
  return WITH_BAND.includes(id) ? "band" : "alone";
}

/** CREW_LABELS name the two kinds of steps. */
export const CREW_LABELS = { alone: "Engineer alone", band: "With the musicians" } as const;

/** RING_PROFILES are the profiles of the mics rung out: the voices. */
export const RING_PROFILES = ["vocal", "backing"];

/** screenKey keys a screen's status and note: "gain:/ch/01", "foh". */
export const screenKey = (s: Screen) => (s.strip ? `${s.step}:${s.strip}` : s.step);

const PER_CHANNEL: StepId[] = ["gain", "lowcut", "eq", "dynamics"];

/**
 * plan lays out the screens: the starting points from the patch, the line check of every channel, the PA, then
 * mic by mic (the vocal mics, mics) its ring-out in the PA and in its wedge,
 * all the mics together, then channel by channel its gain, low cut, EQ and
 * dynamics (the musician plays that instrument once), or step by step with
 * byStep, then the monitors, the band and the save.
 */
export function plan(channels: string[], steps: StepId[], byStep = false, mics: string[] = []): Screen[] {
  const want = new Set(steps);
  const out: Screen[] = [];
  const each = (per: StepId[], strips: string[]) => {
    const ss = per.filter((s) => want.has(s));
    if (byStep) ss.forEach((step) => strips.forEach((strip) => out.push({ step, strip })));
    else strips.forEach((strip) => ss.forEach((step) => out.push({ step, strip })));
  };
  if (want.has("prep") && channels.length) out.push({ step: "prep" });
  if (want.has("linecheck")) channels.forEach((strip) => out.push({ step: "linecheck", strip }));
  if (want.has("foh")) out.push({ step: "foh" });
  const ringMics = mics.filter((m) => channels.includes(m));
  each(["ringfoh", "ringout"], ringMics);
  if (want.has("ringall") && ringMics.length) out.push({ step: "ringall" });
  each(PER_CHANNEL, channels);
  (["monitors", "band", "save"] as StepId[]).forEach((s) => want.has(s) && out.push({ step: s }));
  return out;
}

/** What became of a screen. */
export type Outcome = "done" | "skipped" | "redo";

/** SIGNAL is the level from which a channel is taken to hear something, in dBFS. */
export const SIGNAL = -50;

/** LineCheck is what the line check of a channel finds. */
export interface LineCheck {
  state: "waiting" | "ok" | "elsewhere";
  /** other chosen channels hearing a sound while this one is checked */
  others: string[];
}

/**
 * lineCheck reads the peaks heard so far: the channel's, and the other
 * chosen channels' over the same time. A sound on another channel while
 * this one hears nothing points at crossed or mislabelled lines.
 */
export function lineCheck(own: number, others: { strip: string; peak: number }[]): LineCheck {
  const lit = others.filter((o) => o.peak >= SIGNAL).map((o) => o.strip);
  if (own >= SIGNAL) return { state: "ok", others: lit };
  return { state: lit.length ? "elsewhere" : "waiting", others: lit };
}

/** PeakWindow keeps the levels of the last windowMs: their loudest peak and their average. */
export class PeakWindow {
  private points: { t: number; db: number }[] = [];
  constructor(private windowMs = 60_000) {}

  push(db: number, t: number) {
    if (Number.isFinite(db)) this.points.push({ t, db });
    const from = t - this.windowMs;
    while (this.points.length && this.points[0].t < from) this.points.shift();
  }

  clear() {
    this.points = [];
  }

  /** peak is the loudest level, -Infinity with none. */
  get peak(): number {
    return this.points.reduce((m, p) => Math.max(m, p.db), -Infinity);
  }

  /** average is the power average of the levels above the floor, in dB; -Infinity with none. */
  get average(): number {
    const heard = this.points.filter((p) => p.db > SIGNAL);
    if (!heard.length) return -Infinity;
    const power = heard.reduce((s, p) => s + Math.pow(10, p.db / 10), 0) / heard.length;
    return 10 * Math.log10(power);
  }

  /** seconds the window holds a sound for */
  heardFor(): number {
    const heard = this.points.filter((p) => p.db > SIGNAL);
    return heard.length < 2 ? 0 : (heard.at(-1)!.t - heard[0].t) / 1000;
  }
}

/** GAIN_TOLERANCE is how far from the target a peak still counts as on it, in dB. */
export const GAIN_TOLERANCE = 3;

export type GainState = "none" | "low" | "ok" | "high";

/** gainState places a peak against the target: none without a sound. */
export function gainState(peak: number, target: number): GainState {
  if (!(peak >= SIGNAL)) return "none";
  if (peak > target + GAIN_TOLERANCE) return "high";
  if (peak < target - GAIN_TOLERANCE) return "low";
  return "ok";
}

/**
 * suggestGain is the headamp gain that brings the peak to the target, in
 * 0.5 dB steps within the headamp's range; null without a sound, or when
 * the change is under half a dB.
 */
export function suggestGain(current: number, peak: number, target: number, min = -12, max = 60): number | null {
  if (!(peak >= SIGNAL) || !Number.isFinite(current)) return null;
  const next = Math.min(max, Math.max(min, Math.round((current + target - peak) * 2) / 2));
  return Math.abs(next - current) < 0.5 ? null : next;
}

/** formatGain writes a gain as the console's text: "+32.5", "-4.0", "0.0". */
export const formatGain = (db: number) => (db > 0 ? "+" : "") + db.toFixed(1);

/** summarize counts the outcomes of a plan. */
export function summarize(screens: Screen[], outcomes: Record<string, Outcome>) {
  const n = { done: 0, skipped: 0, redo: 0, open: 0 };
  screens.forEach((s) => {
    const o = outcomes[screenKey(s)];
    if (o) n[o]++;
    else n.open++;
  });
  return n;
}

/** report writes the soundcheck as plain text: every screen, its outcome and its note. */
export function report(screens: Screen[], outcomes: Record<string, Outcome>, notes: Record<string, string>, name: (strip: string) => string, at: Date): string {
  const lines = [`Soundcheck report, ${at.toLocaleString()}`, ""];
  screens.forEach((s) => {
    const k = screenKey(s);
    const what = stepById(s.step).label + (s.strip ? ` · ${name(s.strip)}` : "");
    lines.push(`${OUTCOME_LABELS[outcomes[k] ?? "open"]}  ${what}${notes[k] ? `: ${notes[k]}` : ""}`);
  });
  return lines.join("\n");
}

export const OUTCOME_LABELS: Record<Outcome | "open", string> = { done: "done", skipped: "skipped", redo: "to redo", open: "not done" };

// --- Ringing out: the RTA of a wedge's bus, the frequency that rings, a cut on the bus EQ ---

/** RING_PROMINENCE is how far a band must stand above its octave around to be taken for a ring, in dB. */
export const RING_PROMINENCE = 10;
/** RING_FRAMES is how many RTA frames in a row (about 50 ms each) the same band must ring. */
export const RING_FRAMES = 5;
/** RING_LOW, RING_HIGH bound the bands searched: feedback lives between them on a wedge. */
export const RING_LOW = 60;
export const RING_HIGH = 12000;

export interface Ring {
  /** the RTA band, 0-99 */
  band: number;
  /** its centre frequency, Hz */
  freq: number;
  /** its level, dB */
  level: number;
  /** how far it stands above the octave around it, dB */
  above: number;
}

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? s[Math.floor(s.length / 2)] : -Infinity;
};

/**
 * findRing finds the band standing out the most from the octave around it
 * (five bands each side), between RING_LOW and RING_HIGH: a ringing
 * frequency is narrow, a loud sound is broad. null when none stands
 * RING_PROMINENCE above.
 */
export function findRing(values: number[], freq: (i: number) => number): Ring | null {
  let best: Ring | null = null;
  for (let i = 0; i < values.length; i++) {
    const f = freq(i);
    if (f < RING_LOW || f > RING_HIGH || !Number.isFinite(values[i])) continue;
    const around = values.slice(Math.max(0, i - 5), i).concat(values.slice(i + 1, i + 6)).filter(Number.isFinite);
    const above = values[i] - median(around);
    if (above >= RING_PROMINENCE && (!best || above > best.above)) best = { band: i, freq: f, level: values[i], above };
  }
  return best;
}

/** RingWatch confirms a ring once the same band (±1) rang RING_FRAMES frames in a row. */
export class RingWatch {
  private band = -1;
  private count = 0;
  push(r: Ring | null): Ring | null {
    if (!r) {
      this.band = -1;
      this.count = 0;
      return null;
    }
    this.count = Math.abs(r.band - this.band) <= 1 ? this.count + 1 : 1;
    this.band = r.band;
    return this.count >= RING_FRAMES ? r : null;
  }
}

/** A band of a bus EQ as read: its number (1-6), type name, frequency (Hz), gain (dB). */
export interface EqBand {
  n: number;
  type: string;
  freq: number;
  gain: number;
}

/** CUT_FIRST, CUT_MORE, CUT_MAX: the first cut on a ring, each next one at the same place, the deepest (dB, parametric). */
export const CUT_FIRST = -6;
export const CUT_MORE = -3;
export const CUT_MAX = -12;
/** CUT_Q is the width of a cut: narrow, to take the ring and leave the voice. */
export const CUT_Q = 8;

/**
 * planCut picks where to cut a ring on a bus EQ: the band already cutting
 * within a sixth of an octave of it goes 3 dB deeper (down to CUT_MAX);
 * else the first unused parametric band (2-5, then 1 and 6) takes a narrow
 * 6 dB cut. null when every band is in use or the cut is at its deepest.
 */
export function planCut(bands: EqBand[], freq: number): { n: number; freq: number; gain: number; q: number; deeper: boolean } | null {
  const near = bands.find((b) => b.gain < 0 && Math.abs(Math.log2(b.freq / freq)) <= 1 / 6);
  if (near) return near.gain <= CUT_MAX ? null : { n: near.n, freq: near.freq, gain: Math.max(CUT_MAX, near.gain + CUT_MORE), q: CUT_Q, deeper: true };
  const free = [2, 3, 4, 5, 1, 6].map((n) => bands.find((b) => b.n === n)).find((b) => b && Math.abs(b.gain) < 0.25);
  return free ? { n: free.n, freq, gain: CUT_FIRST, q: CUT_Q, deeper: false } : null;
}

/** formatHz writes a frequency for people: "630 Hz", "2.5 kHz". */
export const hz = (f: number) => (f >= 1000 ? `${(f / 1000).toFixed(f >= 10000 ? 0 : 1)} kHz` : `${Math.round(f)} Hz`);

/** PEAK_HOLD_MS is how long a band's peak stays put before it falls. */
export const PEAK_HOLD_MS = 1000;
/** PEAK_FALL is how fast a held peak falls after that, in dB per second. */
export const PEAK_FALL = 30;

/**
 * PeakHold keeps each RTA band's highest level for PEAK_HOLD_MS, then lets
 * it fall at PEAK_FALL dB/s: a ring that popped for a moment stays on the
 * screen long enough to be read.
 */
export class PeakHold {
  private level: number[] = [];
  private at: number[] = [];
  push(values: number[], now: number): number[] {
    values.forEach((v, i) => {
      if (!Number.isFinite(v)) return;
      const held = this.peak(i, now);
      if (!Number.isFinite(held) || v >= held) {
        this.level[i] = v;
        this.at[i] = now;
      }
    });
    return values.map((_, i) => this.peak(i, now));
  }
  /** peak is band i's held level at now. */
  peak(i: number, now: number): number {
    const l = this.level[i];
    if (l === undefined) return NaN;
    const late = now - this.at[i] - PEAK_HOLD_MS;
    return late > 0 ? l - (PEAK_FALL * late) / 1000 : l;
  }
  clear() {
    this.level = [];
    this.at = [];
  }
}

/** RTA_RANGE is the height of the ring-out analyser, in dB. */
export const RTA_RANGE = 60;

/**
 * rtaTop is the analyser's top, in dB on a 6 dB step, following the loudest
 * held peak with 3 dB of room: raised at once, lowered only once the peak
 * is 12 dB under it, so the scale does not jump about. -90 to 0.
 */
export function rtaTop(previous: number, loudest: number): number {
  if (!Number.isFinite(loudest)) return Number.isFinite(previous) ? previous : -30;
  const want = Math.min(0, Math.max(-90 + RTA_RANGE, Math.ceil((loudest + 3) / 6) * 6));
  if (!Number.isFinite(previous) || want > previous || loudest < previous - 12) return want;
  return previous;
}
