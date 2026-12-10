// Ringing out a wedge, for the guided soundcheck: the RTA of the wedge's
// bus after its EQ, the frequency that rings marked the moment it pops up
// (and kept in a list once it held), a button cutting it on the bus EQ (a
// narrow parametric cut, deeper at the same place), and one muting the
// wedge. It never raises a level: the engineer makes the wedge ring.

import { useEffect, useRef, useState } from "react";
import { rtaRects } from "../components/RtaBars";
import { useRtaWindow } from "../components/Geq";
import type { EqBand, Ring } from "../lib/guided";
import { RingWatch, findRing, hz, planCut } from "../lib/guided";
import { range, two } from "../lib/num";
import { RTA_POST, rtaFreq } from "../lib/rta";
import { fromDisplay, prettyText, toDisplay } from "../lib/values";
import { useCanWrite, useMeterGroup, useNodes, useValue } from "../store/hooks";
import { store } from "../store/store";

const W = 720;
const H = 220;
const PAD = 34;
const F_LO = 20;
const F_HI = 20000;
const x = (f: number) => PAD + ((W - PAD - 8) * Math.log(f / F_LO)) / Math.log(F_HI / F_LO);
const TICKS = [50, 100, 200, 500, 1000, 2000, 5000, 10000];

/** busRtaSource is the RTA source of bus n (1-16) after its EQ. */
export const busRtaSource = (n: number) => 47 + n + RTA_POST;

function display(addr: string): number {
  const leaf = store.leaf(addr);
  const v = store.getValue(addr);
  return leaf && v ? toDisplay(leaf.field.type, Number(v.value)) : NaN;
}

/** write sets a parameter from its shown value (dB, Hz), through its type's steps. */
function write(addr: string, value: number) {
  const t = store.leaf(addr)?.field.type;
  if (t) store.set(addr, fromDisplay(t, Math.max(t.min ?? value, Math.min(t.max ?? value, value))));
}

/** writeEnum sets an enum parameter by its name. */
function writeEnum(addr: string, name: string) {
  const i = store.leaf(addr)?.field.type.names?.indexOf(name) ?? -1;
  if (i >= 0) store.set(addr, i);
}

function busBands(bus: string): EqBand[] {
  return range(1, 6).map((n) => {
    const p = `${bus}/eq/${n}`;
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

export function RingOut({ wedge, onWedge }: { wedge: number; onWedge(n: number): void }) {
  const bus = `/bus/${two(wedge)}`;
  useNodes(range(1, 16).map((n) => `/bus/${two(n)}/config`));
  useNodes([`${bus}/eq`, ...range(1, 6).map((n) => `${bus}/eq/${n}`), `${bus}/mix`]);
  const can = useCanWrite(`${bus}/eq/1/g`);

  // the RTA listens to the wedge's bus after its EQ, asked once per wedge when writes are armed
  const want = busRtaSource(wedge);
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
  const win = useRtaWindow();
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

  const bands = busBands(bus);
  const cuts = bands.filter((b) => b.gain < 0);
  const target = now ?? (heard[0] ? { freq: heard[0].freq } : null);
  const plan = target ? planCut(bands, target.freq) : null;
  const cut = () => {
    if (!plan) return;
    const p = `${bus}/eq/${plan.n}`;
    store.set(`${bus}/eq/on`, 1);
    writeEnum(`${p}/type`, "PEQ");
    write(`${p}/f`, plan.freq);
    write(`${p}/q`, plan.q);
    write(`${p}/g`, plan.gain);
  };
  const on = Number(useValue(`${bus}/mix/on`)?.value ?? 1) === 1;
  const name = (n: number) => prettyText(store.getValue(`/bus/${two(n)}/config/name`)?.text) || `Bus ${two(n)}`;

  return (
    <div className="guided-help ringout">
      <div className="row ringout-bar">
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
        <span className="topbar-gap" />
        <button type="button" className={"btn" + (on ? " danger" : " primary")} disabled={!can} onClick={() => store.set(`${bus}/mix/on`, on ? 0 : 1)}>
          {on ? "Mute the wedge" : "Unmute the wedge"}
        </button>
      </div>
      <svg className="ringout-rta" viewBox={`0 0 ${W} ${H + 22}`} role="img" aria-label={`RTA of ${name(wedge)} after its EQ`}>
        <rect x={PAD} y={0} width={W - PAD - 8} height={H} className="ringout-bg" />
        {TICKS.map((f) => (
          <g key={f}>
            <line x1={x(f)} x2={x(f)} y1={0} y2={H} className="ringout-grid" />
            <text x={x(f)} y={H + 16} textAnchor="middle" className="ringout-tick">
              {f >= 1000 ? `${f / 1000}k` : f}
            </text>
          </g>
        ))}
        <g className="ringout-bars">{rta && listening ? rtaRects(rta, win, x, PAD, W - 8, H) : null}</g>
        {cuts.map((b) => (
          <g key={b.n} className="ringout-cut">
            <line x1={x(b.freq)} x2={x(b.freq)} y1={0} y2={H} />
            <text x={x(b.freq) + 4} y={H - 6}>
              {b.gain.toFixed(0)} dB
            </text>
          </g>
        ))}
        {now && (
          <g className="ringout-ring">
            <line x1={x(now.freq)} x2={x(now.freq)} y1={0} y2={H} />
            <rect x={Math.min(x(now.freq) + 6, W - 150)} y={6} width={140} height={26} rx={5} />
            <text x={Math.min(x(now.freq) + 14, W - 142)} y={24}>
              Ringing ≈ {hz(now.freq)}
            </text>
          </g>
        )}
      </svg>
      <p className={"guided-light " + (now ? "bad" : listening ? "ok" : "")}>
        {!can
          ? "Arm writes: the RTA is set on the wedge and the cuts are written to its EQ."
          : !listening
            ? "Setting the RTA on the wedge…"
            : now
              ? `Ringing at about ${hz(now.freq)}, ${now.above.toFixed(0)} dB above the rest.`
              : "Listening: make the wedge ring (raise it slowly, or bring the mic closer to it)."}
      </p>
      <p>
        <button type="button" className="btn primary" disabled={!can || !plan} onClick={cut}>
          {plan ? `${plan.deeper ? "Cut deeper" : "Cut"} ${hz(plan.freq)} (${plan.gain} dB, band ${plan.n})` : target ? "No EQ band left" : "Cut the ring"}
        </button>{" "}
        <span className="muted">a narrow cut on the wedge's EQ, undoable</span>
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
          Cuts on this wedge: {cuts.map((b) => `${hz(b.freq)} ${b.gain.toFixed(1)} dB`).join(", ")}. Two or three are usually enough: stop when several frequencies ring at once, or with 6-10 dB of margin on the fader.
        </p>
      )}
    </div>
  );
}
