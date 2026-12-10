// Ringing out a vocal mic, for the guided soundcheck, in its wedge or in the
// PA: the RTA of the wedge's bus (or of the main L/R) after its EQ, the
// frequency that rings marked the moment it pops up (and kept in a list once
// it held), a button cutting it (a narrow parametric cut, deeper at the same
// place) on the wedge's EQ, or on the mic's own channel EQ for the PA, and
// one muting the wedge, or the mic. It never raises a level: the engineer
// makes it ring.

import { useEffect, useRef, useState } from "react";
import type { EqBand, Ring } from "../lib/guided";
import { PeakHold, RTA_RANGE, RingWatch, findRing, hz, planCut, rtaTop } from "../lib/guided";
import { range, two } from "../lib/num";
import { RTA_POST, rtaFreq } from "../lib/rta";
import { fromDisplay, prettyText, toDisplay } from "../lib/values";
import { useCanWrite, useMeterGroup, useNodes, useValue } from "../store/hooks";
import { store } from "../store/store";

// the analyser: a log frequency axis from 20 Hz to 20 kHz, a dB axis
// RTA_RANGE high under a top that follows the loudest peak
const W = 900;
const H = 300;
const LEFT = 40;
const RIGHT = W - 6;
const F_LO = 18;
const F_HI = 20000;
const x = (f: number) => LEFT + ((RIGHT - LEFT) * Math.log(f / F_LO)) / Math.log(F_HI / F_LO);
const LABELS = [20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000];
const MINOR = [30, 40, 60, 70, 80, 90, 300, 400, 600, 700, 800, 900, 3000, 4000, 6000, 7000, 8000, 9000];
const HALF_BAND = Math.pow(2, 1 / 20); // a band spans a tenth of an octave
const freqLabel = (f: number) => (f >= 1000 ? `${f / 1000}k` : String(f));

/** busRtaSource is the RTA source of bus n (1-16) after its EQ. */
export const busRtaSource = (n: number) => 47 + n + RTA_POST;

function display(addr: string): number {
  const leaf = store.leaf(addr);
  const v = store.getValue(addr);
  return leaf && v ? toDisplay(leaf.field.type, Number(v.value)) : NaN;
}

/** write sets a parameter from its shown value (dB, Hz), through its type's steps. */
export function write(addr: string, value: number) {
  const t = store.leaf(addr)?.field.type;
  if (!t) return;
  // a type's ends can run either way (Q goes from 10 down to 0.3)
  const lo = Math.min(t.min ?? value, t.max ?? value);
  const hi = Math.max(t.min ?? value, t.max ?? value);
  store.set(addr, fromDisplay(t, Math.max(lo, Math.min(hi, value))));
}

/** writeEnum sets an enum parameter by its name. */
export function writeEnum(addr: string, name: string) {
  const i = store.leaf(addr)?.field.type.names?.indexOf(name) ?? -1;
  if (i >= 0) store.set(addr, i);
}

function eqBands(path: string, count: number): EqBand[] {
  return range(1, count).map((n) => {
    const p = `${path}/eq/${n}`;
    const type = store.leaf(`${p}/type`)?.field.type.names?.[Number(store.getValue(`${p}/type`)?.value)] ?? "";
    return { n, type, freq: display(`${p}/f`), gain: display(`${p}/g`) };
  });
}

/** A ring heard: where, how far above the rest, when, how many times. */
interface Heard {
  freq: number;
  above: number;
  at: number;
  times: number;
}

/** MAIN_RTA is the RTA source of the main L/R after its EQ. */
export const MAIN_RTA = 70 + RTA_POST;

/** FX_BUS tells a bus feeding an effect by its name: not a wedge. */
const FX_BUS = /fx|rev|verb|hall|plate|room|delay|dly|echo|chorus/i;

/**
 * guessWedge is the bus named after the channel's singer ("Vx Theo" and
 * "Theo wedge"), or else the one the channel sends the most to, among its
 * sends that are on and not to an effect: its wedge. 1 when none.
 */
export function guessWedge(strip: string): number {
  const words = prettyText(store.getValue(`${strip}/config/name`)?.text)
    .toLowerCase()
    .split(/[^a-zà-ÿ0-9]+/)
    .filter((w) => w.length >= 3 && !/^(vox|voc|voix|lead|back|chant|mic)$/.test(w));
  for (const n of range(1, 16)) {
    const bus = prettyText(store.getValue(`/bus/${two(n)}/config/name`)?.text).toLowerCase();
    if (!FX_BUS.test(bus) && words.some((w) => bus.includes(w))) return n;
  }
  let best = 1;
  let level = -1;
  for (const n of range(1, 16)) {
    if (FX_BUS.test(prettyText(store.getValue(`/bus/${two(n)}/config/name`)?.text))) continue;
    const on = Number(store.getValue(`${strip}/mix/${two(n)}/on`)?.value ?? 0) === 1;
    const l = Number(store.getValue(`${strip}/mix/${two(n)}/level`)?.value ?? 0);
    if (on && l > level) {
      best = n;
      level = l;
    }
  }
  return best;
}

interface RingOutProps {
  /** the vocal mic rung out */
  strip: string;
  /** in its wedge, or in the PA */
  target: "wedge" | "main";
  wedge: number;
  onWedge(n: number): void;
}

export function RingOut({ strip, target, wedge, onWedge }: RingOutProps) {
  const main = target === "main";
  const bus = `/bus/${two(wedge)}`;
  // the EQ the cuts go on: the wedge's, or the mic's own for the PA
  const eqPath = main ? strip : bus;
  const eqCount = main ? 4 : 6;
  const mutePath = main ? strip : bus;
  useNodes(range(1, 16).map((n) => `/bus/${two(n)}/config`));
  useNodes([`${eqPath}/eq`, ...range(1, eqCount).map((n) => `${eqPath}/eq/${n}`), `${mutePath}/mix`]);
  const can = useCanWrite(`${eqPath}/eq/1/g`);

  // the RTA listens to the wedge's bus, or the main L/R, after its EQ, asked once when writes are armed
  const want = main ? MAIN_RTA : busRtaSource(wedge);
  const src = useValue("/-stat/rtasource");
  const asked = useRef(-1);
  useEffect(() => {
    if (can && asked.current !== want && Number(store.getValue("/-stat/rtasource")?.value ?? -1) !== want) {
      asked.current = want;
      store.set("/-action/setrtasrc", want);
    }
  }, [can, want]);
  const listening = Number(src?.value) === want;

  const rta = useMeterGroup("15");
  const hold = useRef(new PeakHold());
  const peaks = useRef<number[]>([]);
  const top = useRef(NaN);
  useEffect(() => hold.current.clear(), [wedge]);
  useEffect(() => {
    if (!listening || !rta) return;
    peaks.current = hold.current.push(rta, Date.now());
  }, [rta]); // eslint-disable-line react-hooks/exhaustive-deps
  top.current = rtaTop(top.current, Math.max(-Infinity, ...peaks.current.filter(Number.isFinite)));
  const y = (db: number) => Math.max(0, Math.min(H, ((top.current - db) / RTA_RANGE) * H));
  const watch = useRef(new RingWatch());
  const [heard, setHeard] = useState<Heard[]>([]);
  const now = listening && rta ? findRing(rta, rtaFreq) : null;
  const held = useRef<Ring | null>(null);
  useEffect(() => {
    const r = watch.current.push(now);
    if (r && (!held.current || Math.abs(held.current.band - r.band) > 1)) {
      setHeard((h) => {
        const same = h.find((x) => Math.abs(Math.log2(x.freq / r.freq)) <= 1 / 6);
        const rest = h.filter((x) => x !== same);
        return [{ freq: r.freq, above: r.above, at: Date.now(), times: (same?.times ?? 0) + 1 }, ...rest].slice(0, 6);
      });
    }
    held.current = r;
  }, [rta]); // eslint-disable-line react-hooks/exhaustive-deps

  const bands = eqBands(eqPath, eqCount);
  const cuts = bands.filter((b) => b.gain < 0);
  const ringAt = now ?? (heard[0] ? { freq: heard[0].freq } : null);
  const plan = ringAt ? planCut(bands, ringAt.freq) : null;
  const cut = () => {
    if (!plan) return;
    const p = `${eqPath}/eq/${plan.n}`;
    store.set(`${eqPath}/eq/on`, 1);
    writeEnum(`${p}/type`, "PEQ");
    write(`${p}/f`, plan.freq);
    write(`${p}/q`, plan.q);
    write(`${p}/g`, plan.gain);
  };
  const on = Number(useValue(`${mutePath}/mix/on`)?.value ?? 1) === 1;
  const what = main ? "mic" : "wedge";
  const name = (n: number) => prettyText(store.getValue(`/bus/${two(n)}/config/name`)?.text) || `Bus ${two(n)}`;

  return (
    <div className="guided-help ringout">
      <div className="row ringout-bar">
        {main ? (
          <p className="muted">The main L/R after its EQ; the cuts go on this mic's own EQ, so the other sources keep those frequencies.</p>
        ) : (
          <label className="form-field">
            <span className="field-label">Wedge</span>
            <select className="input" value={wedge} onChange={(e) => onWedge(Number(e.target.value))}>
              {range(1, 16).map((n) => (
                <option key={n} value={n}>
                  Bus {two(n)} · {name(n)}
                </option>
              ))}
            </select>
          </label>
        )}
        <span className="topbar-gap" />
        <button type="button" className={"btn" + (on ? " danger" : " primary")} disabled={!can} onClick={() => store.set(`${mutePath}/mix/on`, on ? 0 : 1)}>
          {on ? `Mute the ${what}` : `Unmute the ${what}`}
        </button>
      </div>
      <svg className="ringout-rta" viewBox={`0 0 ${W} ${H + 24}`} role="img" aria-label={main ? "RTA of the main L/R after its EQ" : `RTA of ${name(wedge)} after its EQ`}>
        <defs>
          <linearGradient id="ringout-level" gradientUnits="userSpaceOnUse" x1={0} x2={0} y1={H} y2={0}>
            <stop offset="0" stopColor="#24548a" />
            <stop offset="0.6" stopColor="#5aa4ef" />
            <stop offset="0.82" stopColor="#8fd0ff" />
            <stop offset="1" stopColor="#f2c14e" />
          </linearGradient>
        </defs>
        <rect x={LEFT} y={0} width={RIGHT - LEFT} height={H} className="ringout-bg" />
        {MINOR.map((f) => (
          <line key={f} x1={x(f)} x2={x(f)} y1={0} y2={H} className="ringout-grid minor" />
        ))}
        {LABELS.map((f) => (
          <g key={f}>
            <line x1={x(f)} x2={x(f)} y1={0} y2={H} className="ringout-grid" />
            <text x={Math.min(x(f), RIGHT - 10)} y={H + 17} textAnchor="middle" className="ringout-tick">
              {freqLabel(f)}
            </text>
          </g>
        ))}
        {range(0, RTA_RANGE / 12).map((k) => {
          const db = top.current - 12 * k;
          return (
            <g key={k}>
              <line x1={LEFT} x2={RIGHT} y1={y(db)} y2={y(db)} className="ringout-grid" />
              <text x={LEFT - 5} y={y(db) + (k === 0 ? 11 : 4)} textAnchor="end" className="ringout-tick">
                {db < 0 ? `−${-db}` : db}
              </text>
            </g>
          );
        })}
        {rta && listening && (
          <g>
            {rta.map((v, i) => {
              const f = rtaFreq(i);
              const x0 = Math.max(LEFT, x(f / HALF_BAND) + 0.6);
              const x1 = Math.min(RIGHT, x(f * HALF_BAND) - 0.6);
              const ring = now && Math.abs(now.band - i) <= 0;
              const p = peaks.current[i];
              return x1 > x0 ? (
                <g key={i}>
                  {Number.isFinite(v) && y(v) < H && (
                    <rect x={x0} y={y(v)} width={x1 - x0} height={H - y(v)} className={ring ? "ringout-bar ring" : "ringout-bar"} />
                  )}
                  {Number.isFinite(p) && y(p) < H && <rect x={x0} y={y(p) - 1} width={x1 - x0} height={2} className={ring ? "ringout-peak ring" : "ringout-peak"} />}
                </g>
              ) : null;
            })}
          </g>
        )}
        {cuts.map((b) => (
          <g key={b.n} className="ringout-cut">
            <line x1={x(b.freq)} x2={x(b.freq)} y1={0} y2={H} />
            <text x={x(b.freq) + 4} y={H - 6}>
              {hz(b.freq)} {b.gain.toFixed(0)} dB
            </text>
          </g>
        ))}
        {heard
          .filter((h) => !now || Math.abs(Math.log2(h.freq / now.freq)) > 1 / 6)
          .map((h) => (
            <path key={h.at} d={`M${x(h.freq) - 6},0 L${x(h.freq) + 6},0 L${x(h.freq)},9 Z`} className="ringout-heard-mark">
              <title>Heard ringing at {hz(h.freq)}</title>
            </path>
          ))}
        {now && (() => {
          const cx = x(now.freq);
          const py = Math.max(44, y(peaks.current[now.band] ?? now.level) - 10);
          const lw = 168;
          const lx = Math.max(LEFT + 2, Math.min(RIGHT - lw - 2, cx - lw / 2));
          return (
            <g className="ringout-ring">
              <line x1={cx} x2={cx} y1={py} y2={H} />
              <rect x={lx} y={py - 36} width={lw} height={30} rx={6} />
              <path d={`M${cx - 6},${py - 7} L${cx + 6},${py - 7} L${cx},${py} Z`} />
              <text x={lx + lw / 2} y={py - 16} textAnchor="middle">
                {hz(now.freq)} · +{now.above.toFixed(0)} dB
              </text>
            </g>
          );
        })()}
      </svg>
      <p className="muted ringout-legend">RTA of the {main ? "main L/R" : "wedge"} after its EQ, a tenth of an octave per bar, in dBFS. The thin line over each bar holds its peak a moment; red marks the ringing frequency, ▼ the ones heard before, green dashes the cuts made.</p>
      <p className={"guided-light " + (now ? "bad" : listening ? "ok" : "")}>
        {!can
          ? `Arm writes: the RTA is set on the ${main ? "main L/R" : "wedge"} and the cuts are written to the ${main ? "mic's" : "wedge's"} EQ.`
          : !listening
            ? `Setting the RTA on the ${main ? "main L/R" : "wedge"}…`
            : now
              ? `Ringing at about ${hz(now.freq)}, ${now.above.toFixed(0)} dB above the rest.`
              : main
                ? "Listening: raise the mic in the PA slowly (its fader, then the main) until it just rings."
                : "Listening: make the wedge ring (raise it slowly, or bring the mic closer to it)."}
      </p>
      <p>
        <button type="button" className="btn primary" disabled={!can || !plan} onClick={cut}>
          {plan ? `${plan.deeper ? "Cut deeper" : "Cut"} ${hz(plan.freq)} (${plan.gain} dB, band ${plan.n})` : ringAt ? "No EQ band left" : "Cut the ring"}
        </button>{" "}
        <span className="muted">a narrow cut on the {main ? "mic's" : "wedge's"} EQ, undoable</span>
      </p>
      {heard.length > 0 && (
        <>
          <h4>Heard ringing</h4>
          <ul className="ringout-heard">
            {heard.map((h) => (
              <li key={h.at}>
                <strong>{hz(h.freq)}</strong> <span className="muted">+{h.above.toFixed(0)} dB · {new Date(h.at).toLocaleTimeString()}{h.times > 1 ? ` · ${h.times} times` : ""}</span>
              </li>
            ))}
          </ul>
        </>
      )}
      {cuts.length > 0 && (
        <p className="muted">
          Cuts on this {what}: {cuts.map((b) => `${hz(b.freq)} ${b.gain.toFixed(1)} dB`).join(", ")}. Two or three are usually enough: stop when several frequencies ring at once, or with 6-10 dB of margin on the fader.
        </p>
      )}
    </div>
  );
}
