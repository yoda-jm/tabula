// The guided soundcheck (lib/guided.ts): what to check before, an instrument
// profile per channel, the steps to do, then one screen per step and per
// channel, and a summary with a report. Kept in the browser, so a reload or
// another page and back carries on where it was.

import { useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { Headamp } from "../components/Headamp";
import { StripMeter, useGroup } from "../components/Meter";
import { ParamControl } from "../components/controls";
import type { Outcome, Screen, StepId } from "../lib/guided";
import {
  GAIN_TOLERANCE,
  OUTCOME_LABELS,
  PRESETS,
  PROFILES,
  PeakWindow,
  RING_PROFILES,
  crewOf,
  CREW_LABELS,
  STEPS,
  formatGain,
  gainState,
  guessProfile,
  isNamed,
  lineCheck,
  SIGNAL,
  plan,
  profileById,
  report,
  screenKey,
  stepById,
  suggestGain,
} from "../lib/guided";
import { toDbfs } from "../lib/meters";
import { two, range } from "../lib/num";
import { go, usePersistent } from "../lib/route";
import { haIndexAddr, headampPath, headampPort } from "../lib/routing";
import { stripByPath } from "../lib/strips";
import { prettyText, toDisplay } from "../lib/values";
import { useCanWrite, useNodes, useValue } from "../store/hooks";
import { store } from "../store/store";
import { CheckSummaryLine } from "./CheckPage";
import { PinkEq } from "./PinkEq";
import { RingOut, guessWedge } from "./RingOut";
import { Scribble } from "../components/Scribble";
import type { StageChannel } from "../lib/stage";
import type { Preset } from "../lib/stage";
import { guessMic, micChoices, presetFor, sourceMicById } from "../lib/stage";
import { StartingPoints } from "./StartingPoints";

type Phase = "setup" | "steps" | "run" | "summary";

export interface GuidedState {
  phase: Phase;
  /** the chosen channels and their profile: /ch/01 → vocal */
  channels: Record<string, string>;
  steps: StepId[];
  preset: string;
  byStep: boolean;
  index: number;
  outcomes: Record<string, Outcome>;
  notes: Record<string, string>;
  /** the wedge being rung out: bus 1-16 */
  wedge: number;
  /** each vocal mic's wedge, once chosen */
  wedges?: Record<string, number>;
  /** the mic on each chosen channel: /ch/01 → beta91a */
  mics?: Record<string, string>;
  /** the switches set on each channel's mic */
  switches?: Record<string, string[]>;
}

export const GUIDED_KEY = "tabula.guided";
const START: GuidedState = { phase: "setup", channels: {}, steps: PRESETS[0].steps, preset: "quick", byStep: false, index: 0, outcomes: {}, notes: {}, wedge: 1 };

const CHANNELS = range(1, 32).map((n) => `/ch/${two(n)}`);

/** PREREQUISITES are done before the assistant: it starts on a rig that is set up. */
const PREREQUISITES = [
  "PA and monitors installed, powered and connected",
  "Stage wired: mics, DIs, multicore or stage box",
  "Channels patched and named, +48 V where needed",
  "Mains in front of the mic line, aimed at the audience and away from the walls and ceiling",
  "Routing set, even if it is quick: channels to the main L/R, monitor sends to their buses, buses and main to their outputs",
  "The pre-show check without a red line",
];

/**
 * SmallRoom helps when the PA rings early because it is close to the mics or
 * the room sends it back: what moves the limit, before any EQ.
 */
function SmallRoom() {
  return (
    <details className="guided-why">
      <summary>Small room: the PA rings early</summary>
      <p className="muted">
        The PA rings when what it sends back into the mic, directly or off the walls, is as loud as the voice. EQ only buys a few dB: the
        distances and the room set the limit (Shure, HyperPhysics).
      </p>
      <ol>
        <li>
          Mains in front of the mics, never behind them, as far forward as the room allows: each doubling of the mic-to-speaker distance gives
          about 6 dB more before it rings (Shure, Yamaha, Sound On Sound).
        </li>
        <li>
          Speakers high, tilted down at the audience, away from walls, ceiling and glass: in a live room the sound bounced back to the stage
          counts as much as the direct sound (Sound On Sound, ProSoundWeb).
        </li>
        <li>
          Past the room's critical distance the reflected sound dominates, and moving the speakers further away no longer helps: try it, the
          limit is found by ear (HyperPhysics).
        </li>
        <li>A hard wall close behind the singers sends the PA back into the front of the mics: hang a heavy drape if you can (Sound On Sound).</li>
        <li>The singer close to the mic: halving the mouth-to-mic distance gives about 6 dB (Shure, potential acoustic gain).</li>
        <li>Fewer open mics, and a quieter stage so the PA need not be as loud (Shure, ProSoundWeb).</li>
        <li>Then ring out as above: a frequency the room makes ring on every mic goes on the main EQ.</li>
      </ol>
    </details>
  );
}

/** channelName is a channel's name on the console, or its number. */
function channelName(strip: string): string {
  return prettyText(store.getValue(`${strip}/config/name`)?.text) || stripByPath(strip)?.label || strip;
}

/** display reads a parameter as shown (dB, Hz), NaN when unknown. */
function display(addr: string): number {
  const leaf = store.leaf(addr);
  const v = store.getValue(addr);
  return leaf && v ? toDisplay(leaf.field.type, Number(v.value)) : NaN;
}

export function GuidedPage() {
  const [st, setSt] = usePersistent<GuidedState>(GUIDED_KEY, START);
  const s = { ...START, ...st };
  const update = (p: Partial<GuidedState>) => setSt({ ...s, ...p });
  const chosen = chosenOf(s);
  const mics = chosen.filter((c) => RING_PROFILES.includes(s.channels[c]));
  const screens = useMemo(() => plan(chosen, s.steps, s.byStep, mics), [chosen.join(","), mics.join(","), s.steps.join(","), s.byStep]); // eslint-disable-line react-hooks/exhaustive-deps
  const preset = PRESETS.find((p) => p.id === s.preset);

  return (
    <div className="page guided">
      <p className="banner guided-experimental">
        <strong>Experimental.</strong> The guided soundcheck is being designed with live engineers: its steps, starting points and rules may change.
        Everything it writes is undoable.
      </p>
      <Stepper phase={s.phase} onGo={(phase) => update({ phase })} canRun={chosen.length > 0 || screens.length > 0} />
      {s.phase === "setup" && <Setup st={s} update={update} />}
      {s.phase === "steps" && <Steps st={s} update={update} screens={screens.length} />}
      {s.phase === "run" &&
        (screens.length ? (
          <Run st={s} update={update} screens={screens} explain={preset?.explain ?? false} />
        ) : (
          <p className="banner">Nothing to do: choose channels and steps first.</p>
        ))}
      {s.phase === "summary" && <Summary st={s} update={update} screens={screens} onRestart={() => setSt({ ...START, channels: s.channels })} />}
    </div>
  );
}

const PHASES: { id: Phase; label: string }[] = [
  { id: "setup", label: "1. Channels" },
  { id: "steps", label: "2. Steps" },
  { id: "run", label: "3. Soundcheck" },
  { id: "summary", label: "4. Summary" },
];

function Stepper({ phase, onGo, canRun }: { phase: Phase; onGo(p: Phase): void; canRun: boolean }) {
  return (
    <nav className="guided-phases" aria-label="Soundcheck stages">
      {PHASES.map((p) => (
        <button
          key={p.id}
          type="button"
          className={"guided-phase" + (p.id === phase ? " active" : "")}
          aria-current={p.id === phase ? "step" : undefined}
          disabled={!canRun && (p.id === "run" || p.id === "summary")}
          onClick={() => onGo(p.id)}
        >
          {p.label}
        </button>
      ))}
    </nav>
  );
}

interface PhaseProps {
  st: GuidedState;
  update(p: Partial<GuidedState>): void;
}

/** stageOf is the chosen channels with their instrument and mic, for the starting points. */
export function stageOf(st: GuidedState): StageChannel[] {
  return chosenOf(st).map((strip) => ({ strip, name: channelName(strip), profile: st.channels[strip], mic: st.mics?.[strip], switches: st.switches?.[strip] }));
}

/** chosenOf is the chosen channels, in console order: any of them can be picked at any time during the soundcheck. */
export function chosenOf(st: GuidedState): string[] {
  return CHANNELS.filter((c) => st.channels[c]);
}

function Setup({ st, update }: PhaseProps) {
  useNodes(CHANNELS.map((c) => `${c}/config`));
  const set = (strip: string, profile: string | null) => {
    const channels = { ...st.channels };
    const mics = { ...st.mics };
    if (profile) {
      channels[strip] = profile;
      if (!(strip in mics)) {
        const g = guessMic(channelName(strip));
        if (g) mics[strip] = g;
      }
    } else delete channels[strip];
    update({ channels, mics });
  };
  const setMic = (strip: string, mic: string) => {
    const mics = { ...st.mics, [strip]: mic };
    if (!mic) delete mics[strip];
    const switches = { ...st.switches };
    delete switches[strip];
    update({ mics, switches });
  };
  const setSwitch = (strip: string, id: string, on: boolean) => {
    const cur = st.switches?.[strip] ?? [];
    update({ switches: { ...st.switches, [strip]: on ? [...cur, id] : cur.filter((x) => x !== id) } });
  };
  const named = CHANNELS.filter((c) => isNamed(prettyText(store.getValue(`${c}/config/name`)?.text)));
  const count = Object.keys(st.channels).length;
  return (
    <>
      <section className="card">
        <header className="section-head">
          <h2>Before the soundcheck</h2>
        </header>
        <p className="muted">The assistant starts on a rig that is set up. Check these first:</p>
        <ul className="guided-prereqs">
          {PREREQUISITES.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
        <CheckSummaryLine />
      </section>
      <section className="card">
        <header className="section-head">
          <h2>Channels and their profile</h2>
          <span className="muted">{count} chosen</span>
        </header>
        <p className="muted">
          Tick the channels to check, give each its instrument, then the mic on it (the most used first). The instrument sets what each step asks for and
          the gain target; the mic adds the phantom, a starting gain, the switches to set on it and an EQ that only adds what it does not do. Both are
          guessed from the channel's name.
        </p>
        <div className="row">
          <button
            type="button"
            className="btn"
            onClick={() =>
              update({
                channels: Object.fromEntries(named.map((c) => [c, st.channels[c] ?? guessProfile(channelName(c))])),
                mics: { ...Object.fromEntries(named.flatMap((c) => (guessMic(channelName(c)) ? [[c, guessMic(channelName(c))!]] : []))), ...st.mics },
              })
            }
          >
            Choose the named channels ({named.length})
          </button>
          <button type="button" className="btn" onClick={() => update({ channels: {} })} disabled={!count}>
            Clear
          </button>
        </div>
        <ul className="guided-channels">
          {CHANNELS.map((c) => (
            <ChannelRow
              key={c}
              strip={c}
              profile={st.channels[c]}
              mic={st.mics?.[c]}
              switches={st.switches?.[c] ?? []}
              onChange={(p) => set(c, p)}
              onMic={(m) => setMic(c, m)}
              onSwitch={(id, on) => setSwitch(c, id, on)}
            />
          ))}
        </ul>
      </section>
      <div className="row guided-nav">
        <span className="topbar-gap" />
        <button type="button" className="btn primary" disabled={!count} onClick={() => update({ phase: "steps" })}>
          Next: the steps
        </button>
      </div>
    </>
  );
}

function ChannelRow({
  strip,
  profile,
  mic,
  switches,
  onChange,
  onMic,
  onSwitch,
}: {
  strip: string;
  profile?: string;
  mic?: string;
  switches: string[];
  onChange(p: string | null): void;
  onMic(m: string): void;
  onSwitch(id: string, on: boolean): void;
}) {
  const name = prettyText(useValue(`${strip}/config/name`)?.text);
  const label = stripByPath(strip)?.label ?? strip;
  return (
    <li className={"guided-channel" + (profile ? " chosen" : "")}>
      <label>
        <input type="checkbox" checked={!!profile} onChange={(e) => onChange(e.target.checked ? guessProfile(name) : null)} />
        <span className="mono muted">{label}</span> <strong>{name || "—"}</strong>
      </label>
      {profile && (
        <select className="input" aria-label={`Profile of ${name || label}`} value={profile} onChange={(e) => onChange(e.target.value)}>
          {PROFILES.map((p) => (
            <option key={p.id} value={p.id}>
              {p.label}
            </option>
          ))}
        </select>
      )}
      {profile && <MicPick profile={profile} mic={mic} switches={switches} label={name || label} onMic={onMic} onSwitch={onSwitch} />}
    </li>
  );
}

/** MicPick chooses the mic on a channel, the most used for its instrument first, and the switches set on it. */
function MicPick({
  profile,
  mic,
  switches,
  label,
  onMic,
  onSwitch,
}: {
  profile: string;
  mic?: string;
  switches: string[];
  label: string;
  onMic(m: string): void;
  onSwitch(id: string, on: boolean): void;
}) {
  const { common, others } = micChoices(profile);
  const m = sourceMicById(mic);
  return (
    <>
      <select className="input" aria-label={`Mic of ${label}`} value={mic ?? ""} onChange={(e) => onMic(e.target.value)}>
        <option value="">Mic not known</option>
        {common.length > 0 && (
          <optgroup label="Most used">
            {common.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
              </option>
            ))}
          </optgroup>
        )}
        <optgroup label={common.length ? "Others" : "Mics"}>
          {others.map((x) => (
            <option key={x.id} value={x.id}>
              {x.name}
            </option>
          ))}
        </optgroup>
      </select>
      {m && (
        <span className="guided-mic muted">
          {m.phantom ? "48 V · " : ""}+{m.gain} dB
          {(m.switches ?? []).map((s) => (
            <label key={s.id} className="guided-switch">
              <input type="checkbox" checked={switches.includes(s.id)} onChange={(e) => onSwitch(s.id, e.target.checked)} /> {s.label}
            </label>
          ))}
        </span>
      )}
    </>
  );
}

/** PresetLine recalls a channel's starting point on its EQ or dynamics screen. */
function PresetLine({ preset, part }: { preset: Preset; part: "eq" | "dyn" }) {
  const hz = (f: number) => (f >= 1000 ? `${+(f / 1000).toFixed(1)} kHz` : `${f} Hz`);
  if (part === "eq")
    return (
      <p className="muted">
        Starting point:{" "}
        {preset.eq.length ? preset.eq.map((m) => `${m.g > 0 ? "+" : "−"}${Math.abs(m.g)} dB at ${hz(m.f)} (${m.why})`).join(", ") : "flat"}
        {preset.dropped.length ? `; not at the console: ${preset.dropped.map((d) => `${d.move.why}, ${d.by}`).join("; ")}` : ""}.
      </p>
    );
  return (
    <p className="muted">
      Starting point: {preset.gate ? "a gate" + (preset.gate.key ? `, keyed ${preset.gate.key.type === "HC12" ? "below" : "on"} ${hz(preset.gate.key.f)}` : "") : "no gate"},{" "}
      {preset.comp ? `a ${preset.comp.ratio}:1 compressor, attack ${preset.comp.attack} ms` : "no compressor"}. {preset.notes.join(" ")} Set the thresholds on
      the real sound.
    </p>
  );
}

/** CrewBadge tells who a step needs: the engineer alone, or the musicians. */
function CrewBadge({ id }: { id: StepId }) {
  const c = crewOf(id);
  return <span className={"guided-crew crew-" + c}>{CREW_LABELS[c]}</span>;
}

function CrewLegend() {
  return (
    <p className="guided-crew-legend muted">
      <span className="guided-crew crew-alone">{CREW_LABELS.alone}</span> before the band plays, on an empty stage{" · "}
      <span className="guided-crew crew-band">{CREW_LABELS.band}</span> each musician plays their part
    </p>
  );
}

function Steps({ st, update, screens }: PhaseProps & { screens: number }) {
  const toggle = (id: StepId, on: boolean) => update({ steps: STEPS.map((s) => s.id).filter((s) => (s === id ? on : st.steps.includes(s))), preset: "" });
  return (
    <section className="card">
      <header className="section-head">
        <h2>Steps</h2>
        <span className="muted">{screens} screens</span>
      </header>
      <div className="guided-presets">
        {PRESETS.map((p) => (
          <button key={p.id} type="button" className={"btn toggle" + (st.preset === p.id ? " lit" : "")} onClick={() => update({ steps: p.steps, preset: p.id })}>
            {p.label}
            <span className="muted"> · {p.text}</span>
          </button>
        ))}
      </div>
      <CrewLegend />
      <ol className="guided-steps">
        {STEPS.map((s) => (
          <li key={s.id} className={"crew-" + crewOf(s.id)}>
            <label>
              <input type="checkbox" checked={st.steps.includes(s.id)} onChange={(e) => toggle(s.id, e.target.checked)} />
              <strong>{s.label}</strong> <CrewBadge id={s.id} /> <span className="muted">{s.scope === "channel" ? "each channel" : s.scope === "mic" ? "each vocal mic" : "once"}</span>
            </label>
            <p className="muted">{s.todo}</p>
          </li>
        ))}
      </ol>
      <label className="row">
        <input type="checkbox" checked={st.byStep} onChange={(e) => update({ byStep: e.target.checked })} />
        <span>Step by step: every channel's gain, then every channel's low cut… (else channel by channel, while the musician plays it)</span>
      </label>
      <div className="row guided-nav">
        <button type="button" className="btn" onClick={() => update({ phase: "setup" })}>
          Back
        </button>
        <span className="topbar-gap" />
        <button type="button" className="btn primary" disabled={!screens} onClick={() => update({ phase: "run", index: 0 })}>
          Start the soundcheck
        </button>
      </div>
    </section>
  );
}

function Run({ st, update, screens, explain }: PhaseProps & { screens: Screen[]; explain: boolean }) {
  const index = Math.min(st.index, screens.length - 1);
  const screen = screens[index];
  const key = screenKey(screen);
  const step = stepById(screen.step);
  const profile = screen.strip ? profileById(st.channels[screen.strip]) : undefined;
  useNodes(CHANNELS.map((c) => `${c}/config`)); // names shown here and in the line check
  const name = screen.strip ? channelName(screen.strip) : "";
  const finish = (o: Outcome | null) => {
    const outcomes = { ...st.outcomes };
    if (o) outcomes[key] = o;
    const next = index + 1;
    update(next >= screens.length ? { outcomes, phase: "summary" } : { outcomes, index: next });
  };
  return (
    <section className="card guided-run">
      <header className="section-head">
        <h2>
          {step.label}
          {screen.strip && (
            <>
              {" · "}
              {name} <span className="muted">({profile?.label})</span>
            </>
          )}
          <CrewBadge id={screen.step} />
        </h2>
        <span className="muted">
          {index + 1} / {screens.length}
        </span>
      </header>
      <div className={"guided-progress crew-" + crewOf(screen.step)} aria-hidden>
        <span style={{ width: `${((index + 1) / screens.length) * 100}%` }} />
      </div>
      <ChannelList screens={screens} index={index} channels={chosenOf(st)} outcomes={st.outcomes} onJump={(i) => update({ index: i })} />
      <p className="guided-todo">{step.todo}</p>
      <ScreenHelp
        key={key}
        screen={screen}
        channels={st.channels}
        stage={stageOf(st)}
        wedge={st.wedges?.[screen.strip ?? ""] ?? guessWedge(screen.strip ?? "")}
        onWedge={(w) => update({ wedges: { ...st.wedges, [screen.strip ?? ""]: w } })}
      />
      <details className="guided-why" open={explain}>
        <summary>Why?</summary>
        <p>{step.why}</p>
      </details>
      <label className="form-field guided-note">
        <span className="field-label">Note</span>
        <input
          className="input"
          value={st.notes[key] ?? ""}
          placeholder="What to remember (kept in the report)"
          onChange={(e) => update({ notes: { ...st.notes, [key]: e.target.value } })}
        />
      </label>
      <div className="row guided-nav">
        <button type="button" className="btn" disabled={index === 0} onClick={() => update({ index: index - 1 })}>
          Back
        </button>
        <span className="topbar-gap" />
        <button type="button" className="btn" onClick={() => finish("redo")}>
          Come back to it
        </button>
        <button type="button" className="btn" onClick={() => finish("skipped")}>
          Skip
        </button>
        <button type="button" className="btn primary" onClick={() => finish("done")}>
          Done, next
        </button>
      </div>
    </section>
  );
}

/**
 * ChannelList is the list of the chosen channels above a channel step, in
 * their console colours: a green tick once the channel's screen of this
 * step is done, a tap to go to any of them (whoever is on stage now). On
 * the line check, a channel other than the one tested that hears a sound
 * lights up: two lines crossed, or bleed.
 */
function ChannelList({ screens, index, channels, outcomes, onJump }: { screens: Screen[]; index: number; channels: string[]; outcomes: Record<string, Outcome>; onJump(i: number): void }) {
  const cur = screens[index];
  const live = cur.step === "linecheck";
  const others = useMemo(() => (live ? channels.filter((c) => c !== cur.strip) : []), [live, cur.strip, channels.join(",")]); // eslint-disable-line react-hooks/exhaustive-deps
  const w = useWindows(others, CROSS_WINDOW);
  if (!cur.strip) return null;
  const go = (c: string) => {
    const same = screens.findIndex((s) => s.strip === c && s.step === cur.step);
    const any = screens.findIndex((s) => s.strip === c);
    if (same >= 0 || any >= 0) onJump(same >= 0 ? same : any);
  };
  return (
    <ul className="guided-list" aria-label="Channels">
      {channels.map((c) => {
        const o = outcomes[screenKey({ step: cur.step, strip: c })];
        const heard = live && c !== cur.strip && (w.get(c)?.peak ?? -Infinity) >= SIGNAL;
        return (
          <li key={c} className={"guided-item" + (o ? " " + o : "") + (heard ? " heard" : "")}>
            <span className="guided-tick" aria-label={o ? OUTCOME_LABELS[o] : "not done"}>
              {o === "done" ? "✓" : o === "skipped" ? "–" : o === "redo" ? "↺" : ""}
            </span>
            <Scribble strip={stripByPath(c)!} nameAddr={`${c}/config/name`} colorAddr={`${c}/config/color`} selected={cur.strip === c} onClick={() => go(c)} />
            {heard && <span className="guided-heard">signal</span>}
          </li>
        );
      })}
    </ul>
  );
}

/** ScreenHelp is a screen's own help: a measure, the profile's words, links. */
function ScreenHelp({
  screen,
  channels,
  stage,
  wedge,
  onWedge,
}: {
  screen: Screen;
  channels: Record<string, string>;
  stage: StageChannel[];
  wedge: number;
  onWedge(n: number): void;
}) {
  const strip = screen.strip ?? "";
  const profile = profileById(channels[strip]);
  const here = stage.find((c) => c.strip === strip);
  const preset = here ? presetFor(here, stage) : undefined;
  switch (screen.step) {
    case "prep":
      return <StartingPoints stage={stage} />;
    case "linecheck":
      return <LineCheckHelp strip={strip} hint={profile.linecheck} others={Object.keys(channels).filter((c) => c !== strip)} />;
    case "gain":
      return (
        <>
          {RING_PROFILES.includes(channels[strip]) && (
            <p className="guided-note">
              This mic's gain was set at show level, with your voice, before its ring-out. Only fine-tune it with the singer: more than 3 dB up and the ring-out
              no longer holds, ring it out again.
            </p>
          )}
          <GainHelp strip={strip} target={profile.peak} hint={profile.gain} />
        </>
      );
    case "lowcut":
      return <LowCutHelp strip={strip} hz={preset?.lowcut ?? profile.lowcut} />;
    case "eq":
      return (
        <Help>
          <p>{profile.eq}</p>
          {preset && <PresetLine preset={preset} part="eq" />}
          <PageLink page="channel" strip={strip} label="Open the channel's EQ" />
        </Help>
      );
    case "dynamics":
      return (
        <Help>
          <p>{profile.dynamics}</p>
          {preset && <PresetLine preset={preset} part="dyn" />}
          <PageLink page="channel" strip={strip} label="Open the channel's gate and compressor" />
        </Help>
      );
    case "foh":
      return (
        <>
          <PinkEq />
          <details className="guided-why" open>
            <summary>Then by ear</summary>
          <ol>
            <li>Play a track you know well, with a natural voice, through a stereo channel (the laptop into the card, or the console's USB player), looped.</li>
            <li>Listen from the front, the back and both sides of the room.</li>
            <li>Thick low mids (250-400 Hz)? Harsh voice (around 2.5 kHz)? Sub level? Correct on the main EQ, cutting first.</li>
            <li>Bypass the main EQ to compare: if it sounds worse with your changes, you cut too much.</li>
          </ol>
          <PageLink page="usb" label="Play a track from the console's USB stick" />
          </details>
        </>
      );
    case "ringfoh":
      return (
        <>
          <details className="guided-why" open>
            <summary>1. The mic's gain at show level</summary>
            <p className="muted">Speak or sing into it where the singer will stand, at their distance, as loud as they will, and bring the peaks to the target. The faders stay at 0 dB, as at the show: the ring-out holds for this gain.</p>
            <GainHelp strip={strip} target={profile.peak} hint={profile.gain} />
          </details>
          <h4>2. Ring it out in the PA</h4>
          <RingOut strip={strip} target="main" wedge={wedge} onWedge={onWedge} />
          <details className="guided-why">
            <summary>The procedure</summary>
            <ol>
              <li>Low cut on the mic, its EQ flat; the other mics closed (each open mic takes about 3 dB of gain before feedback, Shure).</li>
              <li>The mic on its stand where the singer will be, facing the way they will.</li>
              <li>Raise it slowly in the PA until it just rings, then back off.</li>
              <li>The frequency shows on the RTA: mute the mic, cut it on the mic's EQ (6 dB, narrow; 3 dB deeper if it comes back).</li>
              <li>Again two or three times. A frequency that rings on every vocal mic goes on the main EQ instead.</li>
            </ol>
          </details>
          <SmallRoom />
        </>
      );
    case "ringout":
      return (
        <>
          <RingOut strip={strip} target="wedge" wedge={wedge} onWedge={onWedge} />
          <details className="guided-why">
            <summary>The procedure</summary>
            <ol>
              <li>The mic in front of its wedge as the singer will hold it, the wedge in the mic's null (behind a cardioid, 55° off the back of a supercardioid, Shure).</li>
              <li>
                Make it ring: raise the wedge's send slowly, or bring the mic closer to the wedge and point it at it. Moving the mic rings at a lower
                level, easier on the ears; check again at show level at the end.
              </li>
              <li>The frequency shows on the RTA as it pops up: mute the wedge, then cut it on the wedge's EQ (6 dB, narrow; 3 dB deeper if it comes back).</li>
              <li>Again two or three times. Stop when several frequencies ring at once, keeping 6-10 dB of margin on the fader.</li>
            </ol>
          </details>
        </>
      );
    case "ringall":
      return (
        <Help>
          <ol>
            <li>Every vocal mic open at its level, in the PA and in the wedges.</li>
            <li>Nothing rings: keep a few dB of fader in hand.</li>
            <li>Something rings: lower the master a few dB rather than cutting more; a frequency that rings on every vocal mic can go on the main EQ.</li>
            <li>An empty room rings sooner than a full one: the audience absorbs sound (Sound On Sound), so the margin found now grows at the show.</li>
          </ol>
        </Help>
      );
    case "monitors":
      return (
        <Help>
          <p>Each musician can set their own mix on their phone: give them a link from the Access page.</p>
          <PageLink page="mix" label="Open the in-ear mixes" />
        </Help>
      );
    case "band":
      return (
        <Help>
          <p>Start a recording with the card's tracks before the song: the virtual soundcheck replays it later.</p>
          <PageLink page="record" label="Open the Record page" />
        </Help>
      );
    case "save":
      return (
        <Help>
          <p>Save the console as a scene named after the band and the date, then keep the report (next screen).</p>
          <PageLink page="scenes" label="Open the Scenes page" />
        </Help>
      );
  }
}

const Help = ({ children }: { children: ReactNode }) => <div className="guided-help">{children}</div>;

function PageLink({ page, strip, label }: { page: "channel" | "usb" | "fx" | "mix" | "record" | "scenes"; strip?: string; label: string }) {
  return (
    <p>
      <a
        href={page === "channel" ? `#/channel${strip}` : `#/${page}`}
        onClick={(e) => {
          e.preventDefault();
          go({ page, strip });
        }}
      >
        {label} →
      </a>
    </p>
  );
}

/** useWindows keeps a PeakWindow per channel from the input meters while the screen shows. */
function useWindows(strips: string[], windowMs = 60_000): Map<string, PeakWindow> {
  const values = useGroup("0");
  const windows = useRef(new Map<string, PeakWindow>());
  useEffect(() => {
    if (!values) return;
    const now = Date.now();
    strips.forEach((s) => {
      let w = windows.current.get(s);
      if (!w) windows.current.set(s, (w = new PeakWindow(windowMs)));
      w.push(toDbfs(values[Number(s.slice(-2)) - 1] ?? 0), now);
    });
  }, [values, strips, windowMs]);
  return windows.current;
}

/** CROSS_WINDOW is how long a sound heard on another channel stays shown during a line check. */
const CROSS_WINDOW = 5000;

const fmtDb = (db: number) => (Number.isFinite(db) ? `${db.toFixed(1)} dBFS` : "—");

function LineCheckHelp({ strip, hint, others }: { strip: string; hint: string; others: string[] }) {
  const mine = useMemo(() => [strip], [strip]);
  const rest = useMemo(() => others, [others.join(",")]); // eslint-disable-line react-hooks/exhaustive-deps
  const own = useWindows(mine).get(strip)?.peak ?? -Infinity;
  const w = useWindows(rest, CROSS_WINDOW);
  const v = lineCheck(
    own,
    rest.map((o) => ({ strip: o, peak: w.get(o)?.peak ?? -Infinity })),
  );
  const s = stripByPath(strip)!;
  return (
    <div className="guided-help guided-measure">
      <StripMeter strip={s} />
      <div>
        <p>{hint}</p>
        <p className={"guided-light " + (v.state === "ok" ? "ok" : v.state === "elsewhere" ? "bad" : "")}>
          {v.state === "ok" ? `Signal found (peak ${fmtDb(own)}).` : v.state === "elsewhere" ? "Nothing here, but another channel hears it." : "Waiting for a sound…"}
        </p>
        {v.others.length > 0 && (
          <div className={"guided-cross " + (v.state === "elsewhere" ? "bad" : "warn")} role="alert">
            <strong>
              {v.state === "elsewhere" ? "Heard on another channel: " : "Also heard on: "}
              {v.others.map(channelName).join(", ")}
            </strong>
            <p>
              {v.state === "elsewhere"
                ? "This line answers on another channel: crossed cables, or a wrong patch or label. Check the stage box input and the patch."
                : "If only this source is playing, the other line is crossed with it or patched twice; a little bleed from a loud source nearby is normal."}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

function GainHelp({ strip, target, hint }: { strip: string; target: number; hint: string }) {
  const strips = useMemo(() => [strip], [strip]);
  const w = useWindows(strips).get(strip);
  const [, force] = useState(0);
  const idx = useValue(haIndexAddr(strip));
  const index = Number(idx?.value ?? -1);
  const ha = headampPort(index) ? `${headampPath(index)}/gain` : undefined;
  useValue(ha);
  const canWrite = useCanWrite(ha);
  const peak = w?.peak ?? -Infinity;
  const gain = ha ? display(ha) : NaN;
  const state = gainState(peak, target);
  const next = ha ? suggestGain(gain, peak, target) : null;
  const off = state === "low" || state === "high";
  const s = stripByPath(strip)!;
  return (
    <div className="guided-help guided-measure">
      <StripMeter strip={s} />
      <div>
        <p>{hint}</p>
        <dl className="guided-figures">
          <dt>Peak, last minute</dt>
          <dd className="mono">{fmtDb(peak)}</dd>
          <dt>Average</dt>
          <dd className="mono">{fmtDb(w?.average ?? -Infinity)}</dd>
          <dt>Target peak</dt>
          <dd className="mono">
            {target} dBFS ±{GAIN_TOLERANCE}
          </dd>
        </dl>
        <p className={"guided-light " + (state === "ok" ? "ok" : state === "none" ? "" : "warn")}>
          {state === "none" ? "Waiting for the musician to play…" : state === "ok" ? "On target." : state === "low" ? "Too low: more gain." : "Too hot: less gain."}
        </p>
        {next !== null && (
          <p>
            <button type="button" className={"btn" + (off ? " primary" : "")} disabled={!canWrite} onClick={() => ha && void store.setText(ha, formatGain(next)).then(() => (w?.clear(), force((n) => n + 1)))}>
              {off ? "Set the gain to" : "Fine-tune the gain to"} {formatGain(next)} dB
            </button>{" "}
            <span className="muted">
              from {formatGain(gain)} dB{!canWrite && " · arm writes to apply"}
            </span>
          </p>
        )}
        <button type="button" className="btn" onClick={() => (w?.clear(), force((n) => n + 1))}>
          Listen again
        </button>
        <Headamp strip={strip} />
      </div>
    </div>
  );
}

function LowCutHelp({ strip, hz }: { strip: string; hz: number }) {
  const on = `${strip}/preamp/hpon`;
  const freq = `${strip}/preamp/hpf`;
  const canWrite = useCanWrite(on);
  useValue(on);
  useValue(freq);
  const apply = async () => {
    if (hz && (await store.setText(freq, String(hz)))) await store.setText(on, "ON");
    if (!hz) await store.setText(on, "OFF");
  };
  return (
    <div className="guided-help">
      <p>
        {hz
          ? `Suggested: low cut on, from ${hz} Hz. Raise it until the sound thins, then back off a little.`
          : "Suggested: no low cut, the instrument lives in the lows."}
      </p>
      <p>
        <button type="button" className="btn primary" disabled={!canWrite} onClick={() => void apply()}>
          {hz ? `Low cut on at ${hz} Hz` : "Low cut off"}
        </button>
        {!canWrite && <span className="muted"> arm writes to apply</span>}
      </p>
      <div className="fields">
        <div className="field">
          <span className="field-label">Low cut</span>
          <ParamControl addr={on} />
        </div>
        <div className="field">
          <span className="field-label">Frequency</span>
          <ParamControl addr={freq} />
        </div>
      </div>
    </div>
  );
}

function Summary({ st, update, screens, onRestart }: PhaseProps & { screens: Screen[]; onRestart(): void }) {
  const [copied, setCopied] = useState("");
  useNodes(CHANNELS.map((c) => `${c}/config`));
  const chosen = CHANNELS.filter((c) => st.channels[c]);
  const perChannel = STEPS.filter((s) => s.scope !== "global" && st.steps.includes(s.id));
  const planned = new Set(screens.map(screenKey));
  const global = screens.filter((s) => !s.strip);
  const text = () => report(screens, st.outcomes, st.notes, channelName, new Date());
  const cell = (k: string) => {
    const o = st.outcomes[k];
    return (
      <td key={k} className={"guided-outcome " + (o ?? "open")} title={st.notes[k] || undefined}>
        {OUTCOME_LABELS[o ?? "open"]}
        {st.notes[k] && " *"}
      </td>
    );
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text());
      setCopied("Report copied.");
    } catch {
      setCopied("The browser refused to copy.");
    }
  };
  const download = () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([text()], { type: "text/plain" }));
    a.download = `soundcheck-${new Date().toISOString().slice(0, 10)}.txt`;
    a.click();
    URL.revokeObjectURL(a.href);
  };
  return (
    <section className="card">
      <header className="section-head">
        <h2>Summary</h2>
      </header>
      {perChannel.length > 0 && (
        <table className="guided-summary">
          <thead>
            <tr>
              <th>Channel</th>
              {perChannel.map((s) => (
                <th key={s.id}>{s.label}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {chosen.map((c) => (
              <tr key={c}>
                <th>
                  {channelName(c)} <span className="muted">{profileById(st.channels[c]).label}</span>
                </th>
                {perChannel.map((s) =>
                  planned.has(`${s.id}:${c}`) ? (
                    cell(`${s.id}:${c}`)
                  ) : (
                    <td key={s.id} className="muted">
                      –
                    </td>
                  ),
                )}
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {global.length > 0 && (
        <ul className="guided-global">
          {global.map((s) => (
            <li key={s.step}>
              <strong>{stepById(s.step).label}</strong>: {OUTCOME_LABELS[st.outcomes[s.step] ?? "open"]}
              {st.notes[s.step] && <span className="muted"> · {st.notes[s.step]}</span>}
            </li>
          ))}
        </ul>
      )}
      <div className="row guided-nav">
        <button type="button" className="btn" onClick={() => update({ phase: "run" })}>
          Back to the soundcheck
        </button>
        <button type="button" className="btn" onClick={onRestart}>
          Start again
        </button>
        <span className="topbar-gap" />
        {copied && <span className="muted">{copied}</span>}
        <button type="button" className="btn" onClick={() => void copy()}>
          Copy the report
        </button>
        <button type="button" className="btn primary" onClick={download}>
          Download the report
        </button>
      </div>
    </section>
  );
}

