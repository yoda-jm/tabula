// The PA's EQ on pink noise, for the guided soundcheck: pink noise from the
// console's oscillator into the main L/R, a mic in the room on a channel,
// the RTA on that channel averaged over a few seconds at a few places, the
// mic's own response taken out (a known model or its calibration file), and
// broad bands fitted on the main EQ inside the band the mic is trusted in.
// It proposes; the engineer applies, then listens.

import { useEffect, useRef, useState } from "react";
import type { TargetId } from "../lib/autoeq";
import { RtaAverage, TARGETS, deviation, fitEq } from "../lib/autoeq";
import type { Band } from "../lib/eq";
import { bandDb } from "../lib/eq";
import { hz } from "../lib/guided";
import { MICS, USABLE_CALIBRATED, curveAt, micById, parseCalibration } from "../lib/mics";
import { range, two } from "../lib/num";
import { usePersistent } from "../lib/route";
import { rtaFreq } from "../lib/rta";
import { prettyText } from "../lib/values";
import { useCanWrite, useMeterGroup, useNodes, useValue } from "../store/hooks";
import { store } from "../store/store";
import { write, writeEnum } from "./RingOut";

const MEASURE_MS = 8000;
/** The main EQ bands the fit writes: 2 to 5, leaving 1 and 6 (often the low and high cuts) alone. */
const EQ_BANDS = [2, 3, 4, 5];
const L_PLUS_R = 18; // /config/osc/dest

const W = 900;
const H = 240;
const LEFT = 40;
const RIGHT = W - 6;
const RANGE = 15;
const x = (f: number) => LEFT + ((RIGHT - LEFT) * Math.log(f / 18)) / Math.log(20000 / 18);
const y = (db: number) => (H / 2) * (1 - Math.max(-RANGE, Math.min(RANGE, db)) / RANGE);
const LABELS = [20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000];

interface MicChoice {
  channel: number;
  mic: string;
  target: TargetId;
  /** calibration file: its name and points */
  cal: { name: string; curve: [number, number][] } | null;
}

/** guessChannel is the channel named like a measurement mic, else 32. */
function guessChannel(): number {
  for (const n of range(1, 32)) {
    if (/mes|meas|rta|ref|ecm|umik|emm/i.test(prettyText(store.getValue(`/ch/${two(n)}/config/name`)?.text))) return n;
  }
  return 32;
}

/** pathOf draws a curve over the RTA bands, broken where it has no value. */
function pathOf(pts: number[], fs: (i: number) => number): string {
  let d = "";
  let pen = false;
  pts.forEach((v, i) => {
    if (!Number.isFinite(v)) {
      pen = false;
      return;
    }
    d += `${pen ? "L" : "M"}${x(fs(i)).toFixed(1)},${y(v).toFixed(1)}`;
    pen = true;
  });
  return d;
}

export function PinkEq() {
  useNodes([...range(1, 32).map((n) => `/ch/${two(n)}/config`), "/config/osc", "/main/st/eq", ...range(1, 6).map((n) => `/main/st/eq/${n}`)]);
  const [choice, setChoice] = usePersistent<MicChoice>("tabula.guided.pinkeq", { channel: 0, mic: "ecm8000", target: "flat", cal: null });
  const channel = choice.channel || guessChannel();
  const mic = micById(choice.mic);
  const cal = mic.kind === "measure" ? choice.cal : null;
  const micDb = (f: number) => (cal ? curveAt(cal.curve, f) : curveAt(mic.curve, f));
  const usable = cal ? USABLE_CALIBRATED : mic.usable;
  const set = (p: Partial<MicChoice>) => setChoice({ ...choice, channel, ...p });

  const can = useCanWrite("/main/st/eq/1/g");
  const canOsc = useCanWrite("/-stat/osc/on");

  // the RTA on the mic's channel, before its EQ, asked once per channel when writes are armed
  const want = channel - 1;
  const src = useValue("/-stat/rtasource");
  const asked = useRef(-1);
  useEffect(() => {
    if (can && asked.current !== want && Number(store.getValue("/-stat/rtasource")?.value ?? -1) !== want) {
      asked.current = want;
      store.set("/-action/setrtasrc", want);
    }
  }, [can, want]);
  const listening = Number(src?.value) === want;

  // pink noise into the main L/R
  const oscOn = Number(useValue("/-stat/osc/on")?.value) === 1;
  const oscType = Number(useValue("/config/osc/type")?.value);
  const oscDest = Number(useValue("/config/osc/dest")?.value);
  const oscLevel = prettyText(useValue("/config/osc/level")?.text);
  const pink = oscOn && oscType === 1 && oscDest >= 16 && oscDest <= 18;
  const [asking, setAsking] = useState(false);
  const startPink = () => {
    setAsking(false);
    store.set("/config/osc/type", 1);
    store.set("/config/osc/dest", L_PLUS_R);
    store.set("/-stat/osc/on", 1);
  };
  const eqOn = Number(useValue("/main/st/eq/on")?.value) === 1;

  // measuring: frames averaged for MEASURE_MS, at as many places as wanted
  const rta = useMeterGroup("15");
  const avg = useRef(new RtaAverage());
  const [places, setPlaces] = useState(0);
  const [until, setUntil] = useState(0);
  const [, tick] = useState(0);
  const measuring = until > Date.now();
  useEffect(() => {
    if (measuring && rta && listening) avg.current.push(rta);
    if (until && !measuring) {
      setUntil(0);
      setPlaces((p) => p + 1);
    }
    tick((t) => t + 1);
  }, [rta]); // eslint-disable-line react-hooks/exhaustive-deps

  const measured = avg.current.count ? avg.current.mean() : null;
  const target = TARGETS[choice.target].at;
  const dev = measured ? deviation(measured, rtaFreq, micDb, usable, target) : null;
  const fit = dev ? fitEq(dev, rtaFreq, EQ_BANDS.length, mic.kind === "vocal" ? 1.4 : undefined) : null;
  const curve = (bands: Band[], f: number) => bands.reduce((s, b) => s + bandDb(b, f), 0);

  const apply = () => {
    if (!fit) return;
    EQ_BANDS.forEach((n, k) => {
      const b = fit.bands[k];
      const p = `/main/st/eq/${n}`;
      writeEnum(`${p}/type`, "PEQ");
      if (b) {
        write(`${p}/f`, b.freq);
        write(`${p}/q`, b.q);
      }
      write(`${p}/g`, b ? b.gain : 0);
    });
    store.set("/main/st/eq/on", 1);
  };

  const loadCal = async (file: File | undefined) => {
    if (!file) return;
    const pts = parseCalibration(await file.text());
    set({ cal: pts ? { name: file.name, curve: pts } : null });
  };

  return (
    <div className="guided-help pinkeq">
      <div className="pinkeq-row">
        <label className="form-field">
          <span className="field-label">Mic on</span>
          <select className="input" value={channel} onChange={(e) => set({ channel: Number(e.target.value) })}>
            {range(1, 32).map((n) => (
              <option key={n} value={n}>
                Ch {two(n)} · {prettyText(store.getValue(`/ch/${two(n)}/config/name`)?.text) || "-"}
              </option>
            ))}
          </select>
        </label>
        <label className="form-field">
          <span className="field-label">Mic</span>
          <select className="input" value={mic.id} onChange={(e) => set({ mic: e.target.value })}>
            <optgroup label="Measurement mics">
              {MICS.filter((m) => m.kind === "measure").map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </optgroup>
            <optgroup label="Vocal mics (fallback)">
              {MICS.filter((m) => m.kind === "vocal").map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </optgroup>
          </select>
        </label>
        {mic.kind === "measure" && (
          <label className="form-field">
            <span className="field-label">Calibration file</span>
            <input className="input" type="file" accept=".txt,.cal,.frd,.csv" onChange={(e) => loadCal(e.target.files?.[0])} />
          </label>
        )}
        <label className="form-field">
          <span className="field-label">Target</span>
          <select className="input" value={choice.target} onChange={(e) => set({ target: e.target.value as TargetId })}>
            {Object.entries(TARGETS).map(([id, t]) => (
              <option key={id} value={id}>
                {t.label}
              </option>
            ))}
          </select>
        </label>
      </div>
      <p className={mic.kind === "vocal" ? "warn-box" : "muted"}>
        {mic.kind === "vocal" ? (
          <>
            <strong>Fallback.</strong> A vocal mic is directional, rolls off the lows and lifts the presence: its response is taken out, and only{" "}
            {hz(usable[0])}–{hz(usable[1])} is used, with broad bands only. Point it at the PA, at ear height, away from walls.{" "}
          </>
        ) : null}
        {cal ? `Calibration ${cal.name} (${cal.curve.length} points): trusted from ${hz(usable[0])} to ${hz(usable[1])}. ` : `${mic.note} `}
        <a href={mic.source.url} target="_blank" rel="noreferrer">
          {mic.source.label}
        </a>
        {mic.kind === "vocal" ? " (curve approximated from the published chart, ±2 dB)." : ""}
      </p>
      <div className="row pinkeq-actions">
        {pink ? (
          <button type="button" className="btn danger" disabled={!canOsc} onClick={() => store.set("/-stat/osc/on", 0)}>
            ■ Stop the pink noise
          </button>
        ) : asking ? (
          <>
            <span className="warn-box">The PA will play pink noise at the oscillator's level ({oscLevel} dB): start low.</span>
            <button type="button" className="btn primary" onClick={startPink}>
              Start it
            </button>
            <button type="button" className="btn" onClick={() => setAsking(false)}>
              Cancel
            </button>
          </>
        ) : (
          <button type="button" className="btn" disabled={!canOsc} onClick={() => setAsking(true)}>
            Pink noise in the PA…
          </button>
        )}
        {eqOn && (
          <button type="button" className="btn" disabled={!can} onClick={() => store.set("/main/st/eq/on", 0)}>
            Bypass the main EQ to measure
          </button>
        )}
        <button type="button" className="btn primary" disabled={!pink || !listening || measuring} onClick={() => setUntil(Date.now() + MEASURE_MS)}>
          {measuring ? "Measuring…" : places ? `Measure another place (${places} so far)` : "Measure here (8 s)"}
        </button>
        {places > 0 && (
          <button
            type="button"
            className="btn"
            onClick={() => {
              avg.current.clear();
              setPlaces(0);
            }}
          >
            Start over
          </button>
        )}
      </div>
      <svg className="pinkeq-plot" viewBox={`0 0 ${W} ${H + 24}`} role="img" aria-label="The PA as the mic hears it, and the EQ proposed">
        <rect x={LEFT} y={0} width={RIGHT - LEFT} height={H} className="ringout-bg" />
        <rect x={LEFT} y={0} width={x(usable[0]) - LEFT} height={H} className="pinkeq-out" />
        <rect x={x(usable[1])} y={0} width={RIGHT - x(usable[1])} height={H} className="pinkeq-out" />
        {LABELS.map((f) => (
          <g key={f}>
            <line x1={x(f)} x2={x(f)} y1={0} y2={H} className="ringout-grid" />
            <text x={Math.min(x(f), RIGHT - 10)} y={H + 17} textAnchor="middle" className="ringout-tick">
              {f >= 1000 ? `${f / 1000}k` : f}
            </text>
          </g>
        ))}
        {[-12, -6, 0, 6, 12].map((db) => (
          <g key={db}>
            <line x1={LEFT} x2={RIGHT} y1={y(db)} y2={y(db)} className={db === 0 ? "pinkeq-zero" : "ringout-grid"} />
            <text x={LEFT - 5} y={y(db) + 4} textAnchor="end" className="ringout-tick">
              {db > 0 ? `+${db}` : db < 0 ? `−${-db}` : 0}
            </text>
          </g>
        ))}
        <text x={(LEFT + x(usable[0])) / 2} y={14} textAnchor="middle" className="pinkeq-out-label">
          not trusted
        </text>
        <text x={(x(usable[1]) + RIGHT) / 2} y={14} textAnchor="middle" className="pinkeq-out-label">
          not trusted
        </text>
        {dev && <path d={pathOf(dev, rtaFreq)} className="pinkeq-heard" />}
        {fit && fit.bands.length > 0 && (
          <>
            <path d={pathOf(range(0, 99).map((i) => curve(fit.bands, rtaFreq(i))), rtaFreq)} className="pinkeq-eq" />
            <path d={pathOf(fit.left, rtaFreq)} className="pinkeq-after" />
          </>
        )}
      </svg>
      <p className="muted ringout-legend">
        <span className="pinkeq-key heard" /> what the mic hears, its own response taken out, smoothed to a third of an octave, against the target (0 dB){" "}
        <span className="pinkeq-key eq" /> the EQ proposed <span className="pinkeq-key after" /> the result expected
      </p>
      {fit && (
        <>
          {fit.bands.length ? (
            <ul className="pinkeq-bands">
              {fit.bands.map((b, k) => (
                <li key={k}>
                  Band {EQ_BANDS[k]}: <strong>{hz(b.freq)}</strong> {b.gain > 0 ? `+${b.gain}` : b.gain} dB, Q {b.q}
                </li>
              ))}
            </ul>
          ) : (
            <p className="guided-light ok">Within 2 dB of the target where the mic is trusted: nothing to correct.</p>
          )}
          <p>
            <button type="button" className="btn primary" disabled={!can || !fit.bands.length} onClick={apply}>
              Apply to the main EQ (bands {EQ_BANDS[0]}-{EQ_BANDS[EQ_BANDS.length - 1]})
            </button>{" "}
            <span className="muted">undoable; then measure again, and listen</span>
          </p>
        </>
      )}
    </div>
  );
}
