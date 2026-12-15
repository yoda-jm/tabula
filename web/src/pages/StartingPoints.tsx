// The "Starting points" screen of the guided soundcheck: from each
// channel's instrument and mic, the phantom, the starting gain, the low cut,
// a gentle EQ that adds only what the mic does not do, and the dynamics of
// the whole stage (lib/stage.ts). It shows them, checks the console against
// the stage rules, and applies them in one click, undoable.

import { useMemo, useState } from "react";
import { range, two } from "../lib/num";
import { haIndexAddr, headampPath, headampPort } from "../lib/routing";
import type { Comp, Finding, Gate, Preset, StageBus, StageChannel } from "../lib/stage";
import { busPreset, busRole, checkStage, presetFor, sourceMicById } from "../lib/stage";
import { formatValue, prettyText } from "../lib/values";
import { useCanWrite, useNodes } from "../store/hooks";
import { store } from "../store/store";
import { write, writeEnum } from "./RingOut";

const BUSES = range(1, 16).map((n) => `/bus/${two(n)}`);

/** read gives a parameter as a scene file shows it: "ON", "4.0", "-20.0". */
function read(addr: string): string | undefined {
  const leaf = store.leaf(addr);
  const v = store.getValue(addr);
  return leaf && v ? formatValue(leaf.field.type, v.value).trim() : undefined;
}

const hz = (f: number) => (f >= 1000 ? `${+(f / 1000).toFixed(1)} kHz` : `${f} Hz`);
const db = (g: number) => (g > 0 ? `+${g}` : `${g}`.replace("-", "−")) + " dB";

function stageBuses(): StageBus[] {
  // a stereo pair shows once: the odd bus, when the even one has the same name
  const all = BUSES.map((path) => ({ path, name: prettyText(store.getValue(`${path}/config/name`)?.text) }));
  return all.filter((b, i) => b.name && !(i % 2 === 1 && all[i - 1].name === b.name));
}

function applyGate(path: string, g: Gate | null) {
  writeEnum(`${path}/gate/on`, g ? "ON" : "OFF");
  if (!g) return;
  writeEnum(`${path}/gate/mode`, "GATE");
  write(`${path}/gate/thr`, g.thr);
  write(`${path}/gate/range`, g.range);
  write(`${path}/gate/attack`, g.attack);
  write(`${path}/gate/hold`, g.hold);
  write(`${path}/gate/release`, g.release);
  writeEnum(`${path}/gate/filter/on`, g.key ? "ON" : "OFF");
  if (g.key) {
    writeEnum(`${path}/gate/filter/type`, g.key.type);
    write(`${path}/gate/filter/f`, g.key.f);
  }
}

function applyComp(path: string, c: Comp | null) {
  writeEnum(`${path}/dyn/on`, c ? "ON" : "OFF");
  if (!c) return;
  writeEnum(`${path}/dyn/mode`, "COMP");
  writeEnum(`${path}/dyn/det`, c.det);
  writeEnum(`${path}/dyn/ratio`, c.ratio);
  write(`${path}/dyn/thr`, c.thr);
  write(`${path}/dyn/knee`, c.knee);
  write(`${path}/dyn/attack`, c.attack);
  write(`${path}/dyn/release`, c.release);
  writeEnum(`${path}/dyn/auto`, "OFF");
  write(`${path}/dyn/mix`, 100);
}

/** applyChannel writes a channel's starting point: headamp, low cut, polarity, EQ (bands 1-3 peaks, 4 the high cut), gate and compressor. */
export function applyChannel(strip: string, p: Preset) {
  const idx = Number(store.getValue(haIndexAddr(strip) ?? "")?.value ?? -1);
  if (headampPort(idx)) {
    if (p.phantom !== null) writeEnum(`${headampPath(idx)}/phantom`, p.phantom ? "ON" : "OFF");
    if (p.gain !== null) write(`${headampPath(idx)}/gain`, p.gain);
  }
  writeEnum(`${strip}/preamp/invert`, p.invert ? "ON" : "OFF");
  writeEnum(`${strip}/preamp/hpon`, p.lowcut ? "ON" : "OFF");
  if (p.lowcut) write(`${strip}/preamp/hpf`, p.lowcut);
  writeEnum(`${strip}/eq/on`, "ON");
  for (let n = 1; n <= 3; n++) {
    const mv = p.eq[n - 1];
    writeEnum(`${strip}/eq/${n}/type`, "PEQ");
    write(`${strip}/eq/${n}/g`, mv ? mv.g : 0);
    if (mv) {
      write(`${strip}/eq/${n}/f`, mv.f);
      write(`${strip}/eq/${n}/q`, mv.q);
    }
  }
  writeEnum(`${strip}/eq/4/type`, p.highcut ? "HCut" : "PEQ");
  if (p.highcut) write(`${strip}/eq/4/f`, p.highcut);
  else write(`${strip}/eq/4/g`, 0);
  applyGate(strip, p.gate);
  applyComp(strip, p.comp);
}

function gateText(g: Gate | null) {
  if (!g) return "no gate";
  return `gate, range ${g.range} dB, release ${g.release} ms` + (g.key ? `, keyed ${g.key.type === "HC12" ? "below" : "on"} ${hz(g.key.f)}` : "");
}

function compText(c: Comp | null, limiter = false) {
  if (!c) return "no compressor";
  return limiter ? `limiter ${c.ratio}:1 at ${c.thr} dB` : `comp ${c.ratio}:1, attack ${c.attack} ms, release ${c.release} ms, ${c.det}`;
}

export function StartingPoints({ stage }: { stage: StageChannel[] }) {
  useNodes([...stage.flatMap((c) => [`${c.strip}/gate`, `${c.strip}/dyn`, `${c.strip}/preamp`, `${c.strip}/eq`]), ...BUSES.flatMap((b) => [`${b}/config`, `${b}/dyn`])]);
  const [, force] = useState(0);
  const [confirm, setConfirm] = useState(false);
  const presets = useMemo(() => stage.map((c) => ({ c, p: presetFor(c, stage) })), [stage]);
  const buses = stageBuses();
  const findings: Finding[] = checkStage(read, stage, buses);
  const canWrite = useCanWrite(stage[0] ? `${stage[0].strip}/dyn/on` : undefined);
  const roles = buses.map((b) => ({ b, role: busRole(b.name) })).filter((x) => x.role !== "other");
  const apply = () => {
    setConfirm(false);
    presets.forEach(({ c, p }) => applyChannel(c.strip, p));
    roles.forEach(({ b, role }) => applyComp(b.path, busPreset(role)));
    store.toast("Starting points applied: undo brings the console back.");
    force((n) => n + 1);
  };
  return (
    <div className="guided-help stage">
      <p className="muted">
        From each channel's instrument and mic (chosen on the Channels page). The EQ adds only what the mic does not already do; the dynamics are
        thought for the whole stage. Thresholds and gains are set at the soundcheck.
      </p>
      <div className="tablewrap">
        <table className="stage-table">
          <thead>
            <tr>
              <th>Channel</th>
              <th>Mic</th>
              <th>Headamp</th>
              <th>Filters</th>
              <th>EQ</th>
              <th>Dynamics</th>
            </tr>
          </thead>
          <tbody>
            {presets.map(({ c, p }) => {
              const mic = sourceMicById(c.mic);
              return (
                <tr key={c.strip}>
                  <td>
                    <strong>{c.name}</strong>
                  </td>
                  <td>
                    {mic?.name ?? <span className="muted">not chosen</span>}
                    {p.onMic.map((t) => (
                      <div key={t} className="stage-onmic">
                        On the mic: {t}
                      </div>
                    ))}
                  </td>
                  <td className="mono">{p.gain === null ? "–" : `${p.phantom ? "48 V · " : ""}+${p.gain} dB`}</td>
                  <td>
                    {p.lowcut ? `low cut ${hz(p.lowcut)}` : "no low cut"}
                    {p.highcut ? `, high cut ${hz(p.highcut)}` : ""}
                    {p.invert ? ", polarity Ø" : ""}
                  </td>
                  <td>
                    {p.eq.length ? (
                      p.eq.map((mv) => (
                        <div key={mv.f}>
                          {db(mv.g)} at {hz(mv.f)} <span className="muted">({mv.why})</span>
                        </div>
                      ))
                    ) : (
                      <div>flat</div>
                    )}
                    {p.dropped.map((d) => (
                      <div key={d.move.f} className="muted stage-dropped">
                        <s>
                          {db(d.move.g)} at {hz(d.move.f)}
                        </s>{" "}
                        {d.by}
                      </div>
                    ))}
                  </td>
                  <td>
                    <div>{gateText(p.gate)}</div>
                    <div>{compText(p.comp)}</div>
                    {p.notes.map((n) => (
                      <div key={n} className="muted">
                        {n}
                      </div>
                    ))}
                  </td>
                </tr>
              );
            })}
            {roles.map(({ b, role }) => (
              <tr key={b.path}>
                <td>
                  <strong>{b.name}</strong>
                </td>
                <td colSpan={4} className="muted">
                  {role === "iem" ? "In-ear mix" : role === "drums" ? "Drum bus" : "Bass group"}
                </td>
                <td>{compText(busPreset(role), role === "iem")}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <h4>The console against the stage rules</h4>
      {findings.length ? (
        <ul className="stage-findings">
          {findings.map((f) => (
            <li key={f.path + f.what}>
              <strong>{f.what}</strong>: {f.fix}.
            </li>
          ))}
        </ul>
      ) : (
        <p className="guided-light ok">Nothing breaks the stage rules.</p>
      )}
      <p>
        {confirm ? (
          <>
            <button type="button" className="btn primary" onClick={apply}>
              Yes, apply
            </button>{" "}
            <button type="button" className="btn" onClick={() => setConfirm(false)}>
              Cancel
            </button>{" "}
            <span className="muted">Phantom goes on where the mics need it; every chosen channel's gain, filters, EQ and dynamics are replaced.</span>
          </>
        ) : (
          <>
            <button type="button" className="btn primary" disabled={!canWrite || !stage.length} onClick={() => setConfirm(true)}>
              Apply the starting points
            </button>{" "}
            <span className="muted">{canWrite ? "phantom, gain, filters, EQ and dynamics of every chosen channel; undoable" : "arm writes to apply"}</span>
          </>
        )}
      </p>
    </div>
  );
}
