// A musician's in-ear mix, made for a phone on stage: a small desk of tall
// faders, one per source sending to their bus (channels, aux inputs, FX
// returns; a linked pair is one), with its name, colour and meter, their own
// bus volume fixed on the right, as tall as the desk, and an overview under
// the sources to slide through them without touching a fader. A musician's QR
// code opens this page only; the engineer sees any bus's mix as the musician does
// (#/mix/3).

import { useEffect, useMemo, useRef, useState } from "react";
import type { KeyboardEvent, PointerEvent, ReactNode, RefObject } from "react";
import { Fader } from "../components/Fader";
import { StripMeter } from "../components/Meter";
import { Scribble } from "../components/Scribble";
import { SourceLink } from "../components/SourceLink";
import { StreamBanner, Toasts, UpdateBanner } from "../components/shell";
import { busLinkAddr, mixBuses } from "../lib/access";
import { api } from "../lib/api";
import type { MixSource } from "../lib/mix";
import { masterBuses, mixSources, panLabel } from "../lib/mix";
import { go, usePersistent } from "../lib/route";
import type { Strip } from "../lib/strips";
import { ALL_STRIPS, colourOf, stripAddrs } from "../lib/strips";
import { clamp01, prettyText, stepSize } from "../lib/values";
import { keepAwake, wakeLockSupported } from "../lib/wakelock";
import { useAccess, useCanWrite, useLeaf, useNodes, useSchema, useStatus, useValue } from "../store/hooks";
import { store } from "../store/store";
import { NotConnected } from "./common";

const SOURCES = ALL_STRIPS.filter((s) => s.kind === "ch" || s.kind === "auxin" || s.kind === "fxrtn");
const BUSES = ALL_STRIPS.filter((s) => s.kind === "bus");
const LINK_NODES = ["/config/chlink", "/config/auxlink", "/config/fxlink", "/config/buslink"];
const CONFIG_NODES = SOURCES.map((s) => s.path + "/config");

/** MusicianApp is the whole GUI of a musician's access: their mix, nothing else. */
export function MusicianApp() {
  const who = useAccess();
  return (
    <div className="app iem-app desk">
      <StreamBanner />
      <UpdateBanner />
      <main className="main">
        <MixPage bus={who?.bus} />
      </main>
      <Toasts />
    </div>
  );
}

/** Leave forgets a musician's access on this device. */
function Leave({ name }: { name?: string }) {
  const leave = async () => {
    await api.logout().catch(() => undefined);
    window.location.replace("/");
  };
  return (
    <span className="iem-leave">
      <span className="muted">{name ? `Access of ${name}` : "Connected"}</span>
      <button type="button" className="btn" onClick={leave} title="Forget this access on this device">
        Leave
      </button>
    </span>
  );
}

/** The "Keep the screen on" setting, and whether the browser keeps it on. */
interface Awake {
  on: boolean;
  set(on: boolean): void;
  active: boolean;
}

export function MixPage({ bus }: { bus?: number }) {
  const schema = useSchema();
  const who = useAccess();
  const engineer = who?.role === "engineer";
  const n = bus && bus >= 1 && bus <= 16 ? bus : undefined;
  // the screen stays on as long as the page shows, whether Options is open or not
  const [awake, setAwake] = usePersistent("tabula.mix.awake", false);
  const active = useWakeLock(awake);
  if (!schema) return <p className="banner">Loading…</p>;
  return (
    <div className={"page mix" + (engineer && n ? " picked" : "")}>
      {engineer && <BusPicker bus={n} />}
      <NotConnected />
      {n ? (
        <BusMix bus={n} awake={{ on: awake, set: setAwake, active }} />
      ) : engineer ? (
        <p className="muted">Pick the bus of an in-ear mix to see it as its musician does.</p>
      ) : null}
    </div>
  );
}

/** useWakeLock keeps the phone's screen on while on, taking the lock again when the page shows; it tells whether it is held. */
function useWakeLock(on: boolean): boolean {
  const [active, setActive] = useState(false);
  useEffect(() => {
    if (!on || !wakeLockSupported()) return;
    return keepAwake(navigator.wakeLock, document, setActive);
  }, [on]);
  return active;
}

function BusPicker({ bus }: { bus?: number }) {
  return (
    <label className="mix-picker">
      <span>In-ear mix</span>
      <select className="select" value={bus ?? ""} onChange={(e) => go({ page: "mix", bus: Number(e.target.value) || undefined })}>
        <option value="">—</option>
        {BUSES.map((b, i) => (
          <BusOption key={b.path} strip={b} n={i + 1} />
        ))}
      </select>
    </label>
  );
}

function BusOption({ strip, n }: { strip: Strip; n: number }) {
  const name = prettyText(useValue(`${strip.path}/config/name`)?.text);
  return <option value={n}>{`Bus ${n}${name ? " — " + name : ""}`}</option>;
}

/** The buses of the mix: the bus, or the linked pair it belongs to (stereo). */
function useMixBuses(bus: number): number[] {
  const link = useValue(busLinkAddr(bus));
  return mixBuses(bus, Number(link?.value) === 1);
}

const pad2 = (n: number) => String(n).padStart(2, "0");
const linked = (flag: string) => Number(store.getValue(flag)?.value) === 1;

function sourceInfo(strip: Strip) {
  const schema = store.schema;
  const a = schema ? stripAddrs(schema, strip) : undefined;
  return {
    name: prettyText(a?.name ? store.getValue(a.name)?.text : ""),
    colour: Number(a?.color ? store.getValue(a.color)?.value : 0) || 0,
  };
}

function BusMix({ bus, awake }: { bus: number; awake: Awake }) {
  const buses = useMixBuses(bus);
  const target = buses[0]; // writes go to the odd bus of a pair: the console mirrors them
  const stereo = buses.length === 2;
  const busPath = `/bus/${pad2(target)}`;
  const name = prettyText(useValue(`${busPath}/config/name`)?.text);
  const [showAll, setShowAll] = usePersistent("tabula.mix.all", false);
  const [pins, setPins] = usePersistent<string[]>(`tabula.mix.pins.${target}`, []);
  const [options, setOptions] = useState(false);
  const status = useStatus();
  const can = useCanWrite(`${busPath}/mix/fader`);
  const who = useAccess();
  const strips = useRef<HTMLDivElement>(null);
  const version = useNodes([...LINK_NODES, ...CONFIG_NODES]);

  const sources = useMemo(
    () => mixSources(SOURCES, linked, sourceInfo, { showAll, pins }),
    [showAll, pins, version], // eslint-disable-line react-hooks/exhaustive-deps -- version: links, names and colours
  );
  const togglePin = (p: string) => setPins(pins.includes(p) ? pins.filter((x) => x !== p) : [...pins, p]);

  return (
    <div className="iem">
      <div className="iem-bar">
        <h2>{name || `Bus ${target}`}</h2>
        <span className="muted">{stereo ? `Buses ${buses[0]}-${buses[1]}, stereo` : `Bus ${target}`}</span>
        <span className="topbar-gap" />
        <button type="button" className="btn" aria-expanded={options} onClick={() => setOptions(!options)}>
          Options
        </button>
      </div>
      {options && (
        <div className="iem-options">
          <label className="check">
            <input type="checkbox" checked={showAll} onChange={(e) => setShowAll(e.target.checked)} /> Show unnamed sources
          </label>
          <WakeLockToggle {...awake} />
          {who?.role === "musician" && <Leave name={who.name} />}
          <p className="muted">
            Drag a fader anywhere along it: it never jumps to your finger. Slide through the sources with the bar under them. ★ keeps a source on the left.
          </p>
          <p className="muted">
            <SourceLink />
          </p>
        </div>
      )}
      {status.connected && !can && <ReadOnlyNote role={who?.role} canWrite={who?.musicians_can_write} />}
      <div className="iem-desk">
        <div className="iem-sources">
          <div className="iem-strips" ref={strips}>
            {sources.map((s) => (
              <SourceStrip key={s.strip.path} source={s} bus={target} stereo={stereo} pinned={pins.includes(s.strip.path)} onPin={() => togglePin(s.strip.path)} />
            ))}
            {!sources.length && <p className="muted iem-empty">No named source sends to this mix: Options → Show unnamed sources.</p>}
          </div>
          <Overview sources={sources} bus={target} scroller={strips} />
        </div>
        <MasterStrip buses={buses} />
      </div>
    </div>
  );
}

function ReadOnlyNote({ role, canWrite }: { role?: string; canWrite?: boolean }) {
  let text = "Writes are not armed: arm them to change this mix.";
  if (role === "musician") {
    text = canWrite ? "This mix cannot be changed from here." : "The engineer has not let musicians change their mix for now.";
  }
  return <p className="banner">{text}</p>;
}

function SourceStrip(props: { source: MixSource; bus: number; stereo: boolean; pinned: boolean; onPin(): void }) {
  const { source, bus } = props;
  const { strip, partner } = source;
  const schema = useSchema();
  const send = `${strip.path}/mix/${pad2(bus)}`;
  const on = useValue(`${send}/on`);
  if (!schema || !store.leaf(`${send}/level`)) return null; // no send to this bus
  const a = stripAddrs(schema, strip);
  const off = on !== undefined && Number(on.value) === 0;
  const label = source.name || source.label;
  return (
    <div className={"iem-strip" + (off ? " off" : "") + (props.pinned ? " pinned" : "")}>
      <div className="iem-head">
        <Scribble strip={{ ...strip, label: source.label }} nameAddr={a.name} colorAddr={a.color} />
        <button
          type="button"
          className={"iem-pin" + (props.pinned ? " lit" : "")}
          aria-pressed={props.pinned}
          aria-label={`Keep ${label} on the left`}
          onClick={props.onPin}
        >
          ★
        </button>
      </div>
      {props.stereo &&
        (partner ? (
          <span className="iem-pan muted" title="A stereo source keeps the pans set on the console">
            stereo
          </span>
        ) : (
          <PanSlider addr={`${send}/pan`} label={label} />
        ))}
      <TallFader addr={`${send}/level`} label={`${label} in my mix`} meter={<StripMeter strip={strip} partner={partner} />} />
      <MuteButton addr={`${send}/on`} label={label} />
    </div>
  );
}

/**
 * MasterStrip is the musician's own volume: their bus fader and mute. A
 * stereo mix shows its odd bus; both are written unless the console links
 * the faders and mutes of the pair (masterBuses).
 */
function MasterStrip({ buses }: { buses: number[] }) {
  const bus = buses[0];
  const strip = BUSES[bus - 1];
  const fdrmute = useValue("/config/linkcfg/fdrmute");
  const paths = masterBuses(buses, Number(fdrmute?.value) === 1).map((b) => `/bus/${pad2(b)}/mix`);
  const also = (name: string) => paths.slice(1).map((p) => `${p}/${name}`);
  return (
    <div className="iem-strip iem-master">
      <div className="iem-master-head">My volume</div>
      <TallFader
        addr={`${paths[0]}/fader`}
        also={also("fader")}
        label="My volume"
        meter={<StripMeter strip={strip} partner={buses.length === 2 ? BUSES[bus] : undefined} />}
      />
      <MuteButton addr={`${paths[0]}/on`} also={also("on")} label="my mix" />
    </div>
  );
}

/** TallFader is a meter and a fader filling the strip's height, with the level below; also are written the same value. */
function TallFader({ addr, also = [], label, meter }: { addr: string; also?: string[]; label: string; meter: ReactNode }) {
  const val = useValue(addr);
  const leaf = useLeaf(addr);
  const can = useCanWrite(addr);
  const text = prettyText(val?.text);
  return (
    <>
      <div className="iem-fader">
        {meter}
        <Fader
          value={Number(val?.value ?? 0)}
          steps={leaf?.field.type.steps}
          disabled={!can || val === undefined}
          label={label}
          valueText={`${text} dB`}
          onChange={(v) => [addr, ...also].forEach((a) => store.set(a, v))}
          onRelease={() => [addr, ...also].forEach((a) => store.flush(a))}
        />
      </div>
      <output className={"db" + (val?.pending ? " pending" : "")}>{val ? text : "—"}</output>
    </>
  );
}

/**
 * PanSlider is a source's pan in the musician's mix. On a phone, a swipe
 * across it scrolls the desk like anywhere else (a slider moved with every
 * swipe): a tap opens a wide slider to change it. With a mouse it is also
 * dragged sideways; the arrow keys nudge it, a double click centres it.
 */
function PanSlider({ addr, label }: { addr: string; label: string }) {
  const val = useValue(addr);
  const can = useCanWrite(addr);
  const [open, setOpen] = useState(false);
  const drag = useRef<{ x: number; v: number; w: number; id: number; moved: boolean } | null>(null);
  if (!val) return <span className="iem-pan" />;
  const v = Number(val.value);
  const shown = panLabel(prettyText(val.text));
  const down = (e: PointerEvent<HTMLButtonElement>) => {
    if (!can || e.pointerType !== "mouse" || e.button !== 0) return; // a touch: the tap opens the slider
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { x: e.clientX, v, w: Math.max(40, e.currentTarget.clientWidth), id: e.pointerId, moved: false };
  };
  const move = (e: PointerEvent<HTMLButtonElement>) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId || (!d.moved && Math.abs(e.clientX - d.x) < 3)) return;
    d.moved = true;
    store.set(addr, clamp01(d.v + (e.clientX - d.x) / d.w));
  };
  const up = () => {
    if (drag.current?.moved) store.flush(addr);
  };
  const key = (e: KeyboardEvent<HTMLButtonElement>) => {
    const delta = { ArrowLeft: -0.02, ArrowRight: 0.02 }[e.key];
    if (!can || delta === undefined) return;
    e.preventDefault();
    store.set(addr, clamp01(v + delta));
    store.flush(addr);
  };
  return (
    <>
      <button
        type="button"
        className="iem-pan"
        disabled={!can}
        aria-label={`Pan of ${label} in my mix: ${shown}`}
        title={can ? "Tap to change the pan (drag it with a mouse, double click to centre it)" : undefined}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={() => (drag.current = null)}
        onClick={() => {
          const dragged = drag.current?.moved;
          drag.current = null;
          if (!dragged) setOpen(true);
        }}
        onDoubleClick={() => {
          store.set(addr, 0.5);
          setOpen(false);
        }}
        onKeyDown={key}
      >
        <span className="iem-pan-track" aria-hidden>
          <span className="iem-pan-mark" style={{ left: `${v * 100}%` }} />
        </span>
        <span className="iem-pan-text">{shown}</span>
      </button>
      {open && <PanSheet addr={addr} label={label} onClose={() => setOpen(false)} />}
    </>
  );
}

/** PanSheet is the wide slider a tap on a pan opens: no swipe of the desk reaches it. */
function PanSheet({ addr, label, onClose }: { addr: string; label: string; onClose(): void }) {
  const val = useValue(addr);
  const leaf = useLeaf(addr);
  const done = useRef<HTMLButtonElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    done.current?.focus();
    const esc = (e: globalThis.KeyboardEvent) => e.key === "Escape" && close.current();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, []);
  const shown = val ? panLabel(prettyText(val.text)) : "—";
  return (
    <div className="overlay" onClick={onClose}>
      <div className="dialog pan-sheet" role="dialog" aria-modal="true" aria-labelledby="pan-title" onClick={(e) => e.stopPropagation()}>
        <h2 id="pan-title">Pan of {label}</h2>
        <div className="pan-sheet-row">
          <span aria-hidden>L</span>
          <input
            type="range"
            min={0}
            max={1}
            step={stepSize(leaf?.field.type.steps) || 0.01}
            value={Number(val?.value ?? 0.5)}
            aria-label={`Pan of ${label} in my mix`}
            aria-valuetext={shown}
            onChange={(e) => store.set(addr, Number(e.target.value))}
            onPointerUp={() => store.flush(addr)}
            onKeyUp={() => store.flush(addr)}
          />
          <span aria-hidden>R</span>
        </div>
        <output className="pan-sheet-value">{shown}</output>
        <div className="dialog-actions">
          <button type="button" className="btn" onClick={() => store.set(addr, 0.5)}>
            Centre
          </button>
          <button ref={done} type="button" className="btn primary" onClick={onClose}>
            Done
          </button>
        </div>
      </div>
    </div>
  );
}

function MuteButton({ addr, also = [], label }: { addr: string; also?: string[]; label: string }) {
  const val = useValue(addr);
  const can = useCanWrite(addr);
  const muted = val !== undefined && Number(val.value) === 0;
  return (
    <button
      type="button"
      className={"btn mute" + (muted ? " lit" : "")}
      aria-pressed={muted}
      aria-label={`Mute ${label}`}
      disabled={!can || val === undefined}
      onClick={() => [addr, ...also].forEach((a) => store.set(a, muted ? 1 : 0))}
    >
      MUTE
    </button>
  );
}

/**
 * Overview is the bar under the sources: every source as a block of its colour,
 * and a window on the ones in view. Dragging along it slides the desk, so the
 * faders are never touched by a swipe meant to scroll.
 */
function Overview({ sources, bus, scroller }: { sources: MixSource[]; bus: number; scroller: RefObject<HTMLDivElement | null> }) {
  const bar = useRef<HTMLDivElement>(null);
  const dragging = useRef<number | null>(null);
  const [view, setView] = useState({ left: 0, width: 1 });
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const update = () => setView({ left: el.scrollLeft / el.scrollWidth, width: el.clientWidth / el.scrollWidth });
    update();
    el.addEventListener("scroll", update, { passive: true });
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => {
      el.removeEventListener("scroll", update);
      ro.disconnect();
    };
  }, [scroller, sources.length]);
  if (view.width >= 0.999) return null; // every source is in view
  const seek = (x: number) => {
    const el = scroller.current;
    const r = bar.current?.getBoundingClientRect();
    if (!el || !r) return;
    const f = (x - r.left) / r.width - el.clientWidth / el.scrollWidth / 2; // centre the window on the finger
    el.scrollLeft = f * el.scrollWidth;
  };
  return (
    <div
      ref={bar}
      className="iem-overview"
      aria-hidden // the desk scrolls by itself for the keyboard and screen readers
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        dragging.current = e.pointerId;
        seek(e.clientX);
      }}
      onPointerMove={(e) => dragging.current === e.pointerId && seek(e.clientX)}
      onPointerUp={() => (dragging.current = null)}
      onPointerCancel={() => (dragging.current = null)}
    >
      {sources.map((s) => (
        <OverviewCell key={s.strip.path} source={s} bus={bus} />
      ))}
      <div className="iem-window" style={{ left: `${view.left * 100}%`, width: `${view.width * 100}%` }} />
    </div>
  );
}

function OverviewCell({ source, bus }: { source: MixSource; bus: number }) {
  const on = useValue(`${source.strip.path}/mix/${pad2(bus)}/on`);
  const c = colourOf(source.colour);
  const off = on !== undefined && Number(on.value) === 0;
  return (
    <span className={`iem-cell c-${c.name}${off ? " off" : ""}`}>
      <span>{source.name || source.label}</span>
    </span>
  );
}

/** WakeLockToggle is the setting that keeps the phone's screen on while the mix page is open (held by MixPage). */
function WakeLockToggle({ on, set, active }: Awake) {
  if (!wakeLockSupported()) return null;
  return (
    <label className="check" title={on && !active ? "The browser refused (the page may need HTTPS or a user gesture)" : undefined}>
      <input type="checkbox" checked={on} onChange={(e) => set(e.target.checked)} /> Keep the screen on
    </label>
  );
}
