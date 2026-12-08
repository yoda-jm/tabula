// Live CUE: listen to a channel of the console's card (or a pair, left and
// right) while it is captured, on this device or on the machine running
// tabula, as an engineer checks a source in the phones. The page says
// plainly what is heard and what is not: the raw signal of the card, late
// on a phone, and only while the card is captured.

import { useEffect, useRef, useState } from "react";
import type { CueChoice, CueState, CueView } from "../lib/cue";
import { CuePlayer, cueApi, pairs, peakOf, singles } from "../lib/cue";
import { meterFraction, toDbfs } from "../lib/meters";
import { keepAwake, wakeLockSupported } from "../lib/wakelock";
import { usePersistent } from "../lib/route";
import { useRecord } from "../store/hooks";

type Where = "here" | "laptop";

export function CuePage() {
  const [view, setView] = useState<CueView | null>(null);
  const [err, setErr] = useState("");
  const [where, setWhere] = usePersistent<Where>("tabula.cue.where", "here");
  const [pairMode, setPairMode] = useState(false);
  const [about, setAbout] = usePersistent("tabula.cue.about", true);
  const [busy, setBusy] = useState(false);
  const record = useRecord();

  // what this device listens to, and how it goes
  const [here, setHere] = useState<number[] | null>(null);
  const [state, setState] = useState<CueState>("idle");
  const [why, setWhy] = useState("");
  const [level, setLevel] = useState(0);
  const [volume, setVolume] = usePersistent("tabula.cue.volume", "0.8");
  const player = useRef<CuePlayer | null>(null);

  const refresh = () =>
    cueApi.get().then(
      (v) => {
        setView(v);
        setErr("");
      },
      (e: Error) => setErr(e.message),
    );
  useEffect(() => {
    void refresh();
    const t = setInterval(refresh, 1000);
    return () => clearInterval(t);
  }, [record?.recording]);

  // the page left: this device stops listening (the laptop goes on)
  useEffect(() => () => player.current?.close(), []);

  // the screen kept on while listening here (a locked phone stops the sound)
  useEffect(() => {
    if (!here || !wakeLockSupported()) return;
    return keepAwake(navigator.wakeLock, document, () => undefined);
  }, [here]);

  useEffect(() => player.current?.setVolume(Number(volume)), [volume]);

  const act = async (f: () => Promise<CueView>) => {
    setBusy(true);
    try {
      setView(await f());
      setErr("");
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const listenHere = (ch: number[] | null) => {
    if (!ch) {
      player.current?.stop();
      setHere(null);
      setLevel(0);
      return;
    }
    if (!player.current) {
      // created in the tap: browsers start audio on a gesture only
      player.current = new CuePlayer({
        state: (s, w) => {
          setState(s);
          setWhy(w ?? "");
        },
        level: setLevel,
      });
      player.current.setVolume(Number(volume));
    }
    player.current.play(ch);
    setHere(ch);
  };

  const laptop = view?.laptop.channels ?? [];
  const heard = where === "here" ? here : laptop.length ? laptop : null;
  const pick = (c: CueChoice) => {
    const same = heard?.join(",") === c.channels.join(",");
    if (where === "here") listenHere(same ? null : c.channels);
    else void act(() => cueApi.laptop(same ? [] : c.channels));
  };

  if (!view) return <div className="page cue">{err ? <p className="banner error">{err}</p> : <p className="banner">Loading…</p>}</div>;

  const choices = pairMode ? pairs(view) : singles(view);
  const captured = view.source !== "";
  return (
    <div className="page cue">
      <section className="card">
        <header className="section-head">
          <h3>Live CUE</h3>
          <Source view={view} />
        </header>
        <p className="cue-lead">
          Tap a channel of the console's card to hear it, live, on this device or on the machine running tabula: a quick check of a source
          while the show goes on.
        </p>
        <details className="cue-about" open={about} onToggle={(e) => setAbout(e.currentTarget.open)}>
          <summary>What you hear, and its limits</summary>
          <ul className="cue-notes">
            <li>
              <b>What you hear</b> is the card's signal as it is recorded: the input after its headamp (gain, 48 V), <b>before</b> the
              console's EQ, gate, compressor, effects and fader. An output the routing sends to the card (a matrix pair, the main) is heard
              as the console sends it.
            </li>
            <li>
              <b>The card must be captured</b>: while a recording runs, or with <i>Listen without recording</i> below (nothing is written).
              A recording starting takes the card over; listening goes on with it, after a second of silence.
            </li>
            <li>
              <b>Latency</b>: about 50 ms on tabula's machine; 0.2 to 0.6 s on a phone or another computer (Wi-Fi, browser buffer). Fine to
              check a source, too late to play along with.
            </li>
            <li>
              <b>On a phone</b>: the sound stops when the phone locks or the page is hidden. On an iPhone, the silent switch may mute it.
              About 0.8 Mbit/s per channel on the Wi-Fi.
            </li>
          </ul>
        </details>
      </section>

      <section className="card">
        <header className="section-head">
          <h3>Capture</h3>
          <Switch
            on={view.monitor}
            disabled={busy}
            onChange={(on) => void act(() => cueApi.monitor(on))}
            label={view.source === "recording" ? "Continue listening after the recording" : "Listen without recording"}
            title={
              view.source === "recording"
                ? "Once this recording stops, keep the card captured (nothing written), so listening goes on"
                : "Capture the card without recording, to listen to it"
            }
          />
        </header>
        {view.source === "recording" && (
          <p className="cue-recording">
            <b>A recording is running:</b> pick any channel below, it is heard from the recording's own capture. Nothing more is written,
            the files and the recording are not touched, and there is nothing to turn on.
            {view.monitor
              ? " Once the recording stops, the card stays captured without recording, and listening goes on."
              : " Once the recording stops, listening stops too, unless Continue listening after the recording is on."}
          </p>
        )}
        {view.error && <p className="error">Audio settings: {view.error} (Record page)</p>}
        {view.monitor_error && <p className="error">Listening stopped: {view.monitor_error}</p>}
        {!view.enabled && !captured && (
          <p className="muted">
            Audio tracks are off on the Record page: listening without recording still uses its device ({view.channels} channels).
          </p>
        )}
        {view.status?.warnings?.map((w) => (
          <p key={w} className="cue-warn">
            {w}
          </p>
        ))}
      </section>

      <section className="card cue-listen">
        <header className="section-head cue-head">
          <div className="seg" role="group" aria-label="Hear on">
            <button type="button" className={"btn seg-btn" + (where === "here" ? " lit" : "")} onClick={() => setWhere("here")}>
              This device
            </button>
            <button type="button" className={"btn seg-btn" + (where === "laptop" ? " lit" : "")} onClick={() => setWhere("laptop")}>
              tabula's machine
            </button>
          </div>
          <div className="seg" role="group" aria-label="Channels">
            <button type="button" className={"btn seg-btn" + (!pairMode ? " lit" : "")} onClick={() => setPairMode(false)}>
              Mono
            </button>
            <button type="button" className={"btn seg-btn" + (pairMode ? " lit" : "")} onClick={() => setPairMode(true)}>
              Stereo pairs
            </button>
          </div>
        </header>
        {where === "here" ? (
          <HereStatus
            channels={here}
            state={state}
            why={why}
            level={level}
            volume={volume}
            setVolume={setVolume}
            onStop={() => listenHere(null)}
          />
        ) : (
          <LaptopStatus view={view} onStop={() => void act(() => cueApi.laptop([]))} />
        )}
        {err && <p className="error">{err}</p>}
        {!captured && <p className="muted">Nothing to hear yet: the card is not captured.</p>}
        <div className={"cue-grid" + (pairMode ? " pairs" : "")}>
          {choices.map((c) => (
            <CueButton
              key={c.key}
              choice={c}
              view={view}
              lit={heard?.join(",") === c.channels.join(",")}
              disabled={busy}
              onClick={() => pick(c)}
            />
          ))}
        </div>
        {view.listeners > 0 && (
          <p className="muted">
            {view.listeners} browser{view.listeners > 1 ? "s" : ""} listening now.
          </p>
        )}
      </section>
    </div>
  );
}

/** Switch is an on/off setting: a label and a sliding switch. */
function Switch(p: { on: boolean; disabled?: boolean; label: string; title?: string; onChange: (on: boolean) => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={p.on}
      className={"cue-switch" + (p.on ? " on" : "")}
      disabled={p.disabled}
      title={p.title}
      onClick={() => p.onChange(!p.on)}
    >
      <span className="cue-switch-label">{p.label}</span>
      <span className="cue-switch-track" aria-hidden="true">
        <span className="cue-switch-knob" />
      </span>
    </button>
  );
}

function Source({ view }: { view: CueView }) {
  if (view.source === "recording") return <span className="pill cue-rec">Recording: listening to its capture</span>;
  if (view.source === "monitor") return <span className="pill ok">Listening, not recording</span>;
  if (view.monitor) return <span className="pill busy">Waiting for the card</span>;
  return <span className="pill">Card not captured</span>;
}

function CueButton({
  choice,
  view,
  lit,
  disabled,
  onClick,
}: {
  choice: CueChoice;
  view: CueView;
  lit: boolean;
  disabled: boolean;
  onClick: () => void;
}) {
  const levels = choice.channels.map((ch) => peakOf(view.status, ch));
  return (
    <button type="button" className={"btn cue-btn" + (lit ? " lit" : "")} disabled={disabled} onClick={onClick} aria-pressed={lit}>
      <span className="cue-num">{choice.label}</span>
      <span className="cue-name">{choice.name || "—"}</span>
      <span className="cue-meters">
        {levels.map((l, i) => (
          <span key={i} className="cue-meter" title={l === undefined ? "not recorded: no level" : `${toDbfs(l).toFixed(0)} dBFS`}>
            <span style={{ width: `${l === undefined ? 0 : meterFraction(toDbfs(l)) * 100}%` }} />
          </span>
        ))}
      </span>
    </button>
  );
}

function HereStatus(p: {
  channels: number[] | null;
  state: CueState;
  why: string;
  level: number;
  volume: string;
  setVolume: (v: string) => void;
  onStop: () => void;
}) {
  if (!p.channels) return <p className="muted">Tap a channel to hear it here (headphones on).</p>;
  const what = p.channels.length > 1 ? `${p.channels[0]} (left) and ${p.channels[1]} (right)` : `channel ${p.channels[0]}`;
  return (
    <div className="cue-status">
      <span>
        {p.state === "playing" ? "Hearing" : p.state === "connecting" ? "Connecting to" : "Waiting for"} {what}
        {p.state === "waiting" && p.why ? `: ${p.why}` : ""}
      </span>
      <span className="cue-meter big" title="what this device hears">
        <span style={{ width: `${meterFraction(toDbfs(p.level)) * 100}%` }} />
      </span>
      <label className="cue-volume">
        Volume
        <input type="range" min={0} max={1} step={0.01} value={p.volume} onChange={(e) => p.setVolume(e.target.value)} />
      </label>
      <button type="button" className="btn" onClick={p.onStop}>
        Stop
      </button>
    </div>
  );
}

function LaptopStatus({ view, onStop }: { view: CueView; onStop: () => void }) {
  const l = view.laptop;
  const ch = l.channels ?? [];
  if (!ch.length)
    return (
      <p className="muted">
        Tap a channel to hear it on the machine running tabula (its output <code>{l.device}</code>: plug the headphones there).
      </p>
    );
  const what = ch.length > 1 ? `${ch[0]} (left) and ${ch[1]} (right)` : `channel ${ch[0]}`;
  return (
    <div className="cue-status">
      <span>
        {l.playing ? "Playing" : "Waiting for"} {what} on <code>{l.device}</code>
        {l.error ? "" : l.playing ? "" : ": the card is not captured"}
      </span>
      {l.error && <span className="error">{l.error}</span>}
      <button type="button" className="btn" onClick={onStop}>
        Stop
      </button>
    </div>
  );
}
