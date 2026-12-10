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
  STEPS,
  formatGain,
  gainState,
  guessProfile,
  isNamed,
  lineCheck,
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
}

export const GUIDED_KEY = "tabula.guided";
const START: GuidedState = { phase: "setup", channels: {}, steps: PRESETS[0].steps, preset: "quick", byStep: false, index: 0, outcomes: {}, notes: {} };

const CHANNELS = range(1, 32).map((n) => `/ch/${two(n)}`);

/** PREREQUISITES are done before the assistant: it starts on a rig that is set up. */
const PREREQUISITES = [
  "PA and monitors installed, powered and connected",
  "Stage wired: mics, DIs, multicore or stage box",
  "Channels patched and named, +48 V where needed",
  "The pre-show check without a red line",
];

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
  const chosen = CHANNELS.filter((c) => s.channels[c]);
  const screens = useMemo(() => plan(chosen, s.steps, s.byStep), [chosen.join(","), s.steps.join(","), s.byStep]); // eslint-disable-line react-hooks/exhaustive-deps
  const preset = PRESETS.find((p) => p.id === s.preset);

  return (
    <div className="page guided">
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

function Setup({ st, update }: PhaseProps) {
  useNodes(CHANNELS.map((c) => `${c}/config`));
  const set = (strip: string, profile: string | null) => {
    const channels = { ...st.channels };
    if (profile) channels[strip] = profile;
    else delete channels[strip];
    update({ channels });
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
          Tick the channels to check and give each an instrument profile: it sets what each step asks for, the gain target and the suggested low cut. The
          profile is guessed from the channel's name.
        </p>
        <div className="row">
          <button
            type="button"
            className="btn"
            onClick={() => update({ channels: Object.fromEntries(named.map((c) => [c, st.channels[c] ?? guessProfile(channelName(c))])) })}
          >
            Choose the named channels ({named.length})
          </button>
          <button type="button" className="btn" onClick={() => update({ channels: {} })} disabled={!count}>
            Clear
          </button>
        </div>
        <ul className="guided-channels">
          {CHANNELS.map((c) => (
            <ChannelRow key={c} strip={c} profile={st.channels[c]} onChange={(p) => set(c, p)} />
          ))}
        </ul>
        <div className="row guided-nav">
          <span className="topbar-gap" />
          <button type="button" className="btn primary" disabled={!count} onClick={() => update({ phase: "steps" })}>
            Next: the steps
          </button>
        </div>
      </section>
    </>
  );
}

function ChannelRow({ strip, profile, onChange }: { strip: string; profile?: string; onChange(p: string | null): void }) {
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
    </li>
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
      <ol className="guided-steps">
        {STEPS.map((s) => (
          <li key={s.id}>
            <label>
              <input type="checkbox" checked={st.steps.includes(s.id)} onChange={(e) => toggle(s.id, e.target.checked)} />
              <strong>{s.label}</strong> <span className="muted">{s.scope === "channel" ? "each channel" : "once"}</span>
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
        </h2>
        <span className="muted">
          {index + 1} / {screens.length}
        </span>
      </header>
      <div className="guided-progress" aria-hidden>
        <span style={{ width: `${((index + 1) / screens.length) * 100}%` }} />
      </div>
      <p className="guided-todo">{step.todo}</p>
      <ScreenHelp key={key} screen={screen} channels={st.channels} />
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
          Done
        </button>
      </div>
    </section>
  );
}

/** ScreenHelp is a screen's own help: a measure, the profile's words, links. */
function ScreenHelp({ screen, channels }: { screen: Screen; channels: Record<string, string> }) {
  const strip = screen.strip ?? "";
  const profile = profileById(channels[strip]);
  switch (screen.step) {
    case "linecheck":
      return <LineCheckHelp strip={strip} hint={profile.linecheck} others={Object.keys(channels).filter((c) => c !== strip)} />;
    case "gain":
      return <GainHelp strip={strip} target={profile.peak} hint={profile.gain} />;
    case "lowcut":
      return <LowCutHelp strip={strip} hz={profile.lowcut} />;
    case "eq":
      return (
        <Help>
          <p>{profile.eq}</p>
          <PageLink page="channel" strip={strip} label="Open the channel's EQ" />
        </Help>
      );
    case "dynamics":
      return (
        <Help>
          <p>{profile.dynamics}</p>
          <PageLink page="channel" strip={strip} label="Open the channel's gate and compressor" />
        </Help>
      );
    case "foh":
      return (
        <Help>
          <ol>
            <li>Play a track you know well, with a natural voice, through a stereo channel (the laptop into the card, or the console's USB player), looped.</li>
            <li>Listen from the front, the back and both sides of the room.</li>
            <li>Thick low mids (250-400 Hz)? Harsh voice (around 2.5 kHz)? Sub level? Correct on the main EQ, cutting first.</li>
            <li>Bypass the main EQ to compare: if it sounds worse with your changes, you cut too much.</li>
          </ol>
          <PageLink page="usb" label="Play a track from the console's USB stick" />
        </Help>
      );
    case "ringout":
      return (
        <Help>
          <ol>
            <li>Low cut on the vocal mic, the wedge's EQ flat, the mic in front of the wedge as the singer will hold it.</li>
            <li>
              Make it ring: raise the wedge's send slowly, or bring the mic closer to the wedge and point it at it. Moving the mic rings at a lower level,
              easier on the ears; check again at show level at the end.
            </li>
            <li>Find the ringing frequency (the RTA on the wedge's graphic EQ) and cut it: the nearest graphic EQ band by 3 dB, or a narrow parametric band by 5-6 dB.</li>
            <li>Again two or three times. Stop when several frequencies ring at once, or with 6-10 dB of margin left on the fader.</li>
          </ol>
          <p className="muted">Never leave a wedge ringing: pull its fader down at once. tabula never raises a level by itself.</p>
          <PageLink page="fx" label="Graphic EQs and the RTA (FX page)" />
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
function useWindows(strips: string[]): Map<string, PeakWindow> {
  const values = useGroup("0");
  const windows = useRef(new Map<string, PeakWindow>());
  useEffect(() => {
    if (!values) return;
    const now = Date.now();
    strips.forEach((s) => {
      let w = windows.current.get(s);
      if (!w) windows.current.set(s, (w = new PeakWindow()));
      w.push(toDbfs(values[Number(s.slice(-2)) - 1] ?? 0), now);
    });
  }, [values, strips]);
  return windows.current;
}

const fmtDb = (db: number) => (Number.isFinite(db) ? `${db.toFixed(1)} dBFS` : "—");

function LineCheckHelp({ strip, hint, others }: { strip: string; hint: string; others: string[] }) {
  const all = useMemo(() => [strip, ...others], [strip, others.join(",")]); // eslint-disable-line react-hooks/exhaustive-deps
  const w = useWindows(all);
  const own = w.get(strip)?.peak ?? -Infinity;
  const v = lineCheck(
    own,
    others.map((o) => ({ strip: o, peak: w.get(o)?.peak ?? -Infinity })),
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
          <p className="muted">
            Also heard on: {v.others.map(channelName).join(", ")}
            {v.state === "elsewhere" ? ": crossed or mislabelled lines?" : " (bleed, or two lines crossed)"}
          </p>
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
  const next = ha && (state === "low" || state === "high") ? suggestGain(gain, peak, target) : null;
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
            <button type="button" className="btn primary" disabled={!canWrite} onClick={() => ha && void store.setText(ha, formatGain(next)).then(() => (w?.clear(), force((n) => n + 1)))}>
              Set the gain to {formatGain(next)} dB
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
  const perChannel = STEPS.filter((s) => s.scope === "channel" && st.steps.includes(s.id));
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
                {perChannel.map((s) => cell(`${s.id}:${c}`))}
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

