// What loading a scene file would change (GET /api/scenefiles/{file}/changes,
// docs/API.md), told as an engineer reads a desk: first what can hurt or
// silence a show (phantom power, mutes, levels going up, patch, effects
// replaced), then everything, strip by strip.

import { fxName } from "./fx";
import { fieldLabel } from "./labels";
import type { Lookup } from "./routing";
import { blockLabel, channelsOnPort, headampPort, outputSource, portLabel, stripName, userSource } from "./routing";
import { ALL_STRIPS, sendTarget, sourceLabel } from "./strips";
import type { Strip } from "./strips";

/** SceneChange is one parameter a scene file would change, its values as the console writes them. */
export interface SceneChange {
  addr: string;
  /** an effect parameter's name */
  label?: string;
  unit?: string;
  before: string;
  after: string;
}

export interface SceneChanges {
  file: string;
  /** the lines a load would send */
  lines: number;
  changes: SceneChange[];
  /** lines a load would skip */
  skipped?: string[];
}

export interface Item {
  label: string;
  before: string;
  after: string;
}

export interface Group {
  id: string;
  label: string;
  items: Item[];
}

/** Highlight is a kind of change to look at before loading; the biggest first in items. */
export interface Highlight {
  label: string;
  /** can damage or feed back: shown as a warning */
  hot: boolean;
  items: string[];
}

export interface Preview {
  count: number;
  highlights: Highlight[];
  groups: Group[];
}

/** LOUDER is the rise of a fader or a preamp worth a look, in dB. */
export const LOUDER = 6;

const STRIPS = new Map(ALL_STRIPS.map((s) => [s.path, s]));

/** stripOf finds the strip a parameter belongs to: /ch/01/mix/03/level → Ch 01. */
function stripOf(addr: string): Strip | undefined {
  const [, a, b] = addr.split("/");
  return STRIPS.get(`/${a}/${b}`);
}

/** db reads a level as the console writes it; -oo counts as the bottom of the fader. */
const db = (text: string) => (text === "-oo" ? -90 : Number(text));

const lower = (s: string) => (/^[A-Z][a-z]/.test(s) ? s[0].toLowerCase() + s.slice(1) : s);

/** groupBits lists the groups of a bitmap: "%00000101" → "1, 3". */
function groupBits(text: string): string {
  const bits = [...text.replace("%", "")].reverse().flatMap((b, i) => (b === "1" ? [i + 1] : []));
  return bits.length ? bits.join(", ") : "none";
}

/** valueText writes a value for people: sources by their name, bitmaps as group numbers, the unit after a number. */
function valueText(c: SceneChange, v: string): string {
  const a = c.addr;
  if (a.endsWith("/keysrc") && v === "0") return "self";
  if (/\/(config\/source|keysrc)$/.test(a)) return sourceLabel(Number(v));
  if (/^\/outputs\/.*\/src$/.test(a)) return outputSource(Number(v)).label;
  if (a.startsWith("/config/userrout/")) {
    const p = userSource(Number(v));
    return p ? portLabel(p) : "OFF";
  }
  if (a.startsWith("/config/routing/")) return blockLabel(v);
  if (/^\/fx\/\d\/type$/.test(a)) return fxName(v);
  if (/\/grp\/(dca|mute)$/.test(a)) return groupBits(v);
  if (isMute(a)) return v === "ON" ? "on" : "muted";
  if (v === "") return "(empty)";
  // 1k49 says its unit, -oo has none
  return c.unit && /^[-+]?[\d.]+$/.test(v) ? `${v} ${c.unit}` : v;
}

const isMute = (addr: string) => /^\/(ch|auxin|fxrtn|bus|mtx|main)\/\w+\/mix\/on$|^\/dca\/\d\/on$/.test(addr);
const isFader = (addr: string) => /^\/(ch|auxin|fxrtn|bus|mtx|main)\/\w+\/mix\/fader$|^\/dca\/\d\/fader$/.test(addr);
const isPatch = (addr: string) => /^\/config\/(routing|userrout)\/|^\/outputs\/\w+\/\d\d\/src$|\/config\/source$/.test(addr);

/** stripParam names a parameter within its strip: "EQ 2 gain", "To Bus 03 Theo IEM level", "Mute". */
function stripParam(l: Lookup, strip: Strip, addr: string): string {
  const rest = addr.slice(strip.path.length + 1).split("/");
  const field = rest[rest.length - 1];
  const name = fieldLabel(addr.slice(0, addr.lastIndexOf("/")), field);
  if (isMute(addr)) return "Mute";
  if (rest.length === 3 && rest[0] === "mix") {
    const t = sendTarget(strip, Number(rest[1]));
    const to = ["To", t.label, stripName(l, t.path)].filter(Boolean).join(" ");
    return `${to} ${field === "type" ? "tap" : lower(name)}`;
  }
  if (rest.length === 3 && rest[0] === "eq") return `EQ ${rest[1]} ${lower(name)}`;
  if (field === "on" && rest.length === 2) return name;
  if (rest[0] === "gate") return `Gate ${lower(name)}`;
  if (rest[0] === "dyn") return `Compressor ${lower(name)}`;
  if (rest[0] === "insert") return `Insert ${lower(name)}`;
  return name;
}

const LINKS: Record<string, string> = {
  chlink: "Link channels",
  auxlink: "Link aux",
  fxlink: "Link FX returns",
  buslink: "Link buses",
  mtxlink: "Link matrices",
  mute: "Mute group",
};
const ROUTING: Record<string, string> = {
  IN: "Inputs",
  PLAY: "Inputs (playback)",
  OUT: "Outputs",
  CARD: "Card",
  AES50A: "AES50 A",
  AES50B: "AES50 B",
};
const OUTPUTS: Record<string, string> = { main: "Output", aux: "Aux out", p16: "P16", aes: "AES", rec: "Recording" };

/** place tells the group of a parameter, and its name there. */
function place(l: Lookup, c: SceneChange, names: Map<string, string>): { id: string; group: string; label: string } {
  const strip = stripOf(c.addr);
  if (strip) {
    const was = stripName(l, strip.path);
    const now = names.get(strip.path);
    const name = now === undefined ? was : `${was || "(no name)"} → ${now || "(no name)"}`;
    return { id: strip.path, group: `${strip.label} ${name}`.trim(), label: stripParam(l, strip, c.addr) };
  }
  const p = c.addr.split("/").slice(1);
  const field = p[p.length - 1];
  switch (p[0]) {
    case "headamp": {
      const port = headampPort(Number(p[1]));
      return { id: "headamp", group: "Preamps", label: `${port ? portLabel(port) : p[1]} ${field === "phantom" ? "+48 V" : field}` };
    }
    case "fx":
      return { id: `/fx/${p[1]}`, group: `Effect ${p[1]}`, label: c.label ?? (field === "type" ? "Effect" : p.slice(2).join(" ")) };
    case "outputs":
      return {
        id: "routing",
        group: "Routing and outputs",
        label: [OUTPUTS[p[1]] ?? p[1], Number(p[2]), ...p.slice(3)].join(" ").replace(/ src$/, ""),
      };
  }
  if (p[1] === "routing") return { id: "routing", group: "Routing and outputs", label: [ROUTING[p[2]] ?? p[2], p[3]].filter(Boolean).join(" ") };
  if (p[1] === "userrout") return { id: "routing", group: "Routing and outputs", label: `User ${p[2]} ${Number(p[3])}` };
  if (LINKS[p[1]]) return { id: "console", group: "Console settings", label: `${LINKS[p[1]]} ${field}` };
  if (p[1] === "userctrl") {
    const kind: Record<string, string> = { enc: "encoder", btn: "button" };
    return { id: "console", group: "Console settings", label: ["Assign", p[2], kind[p[3]] ?? p[3], p[4]].filter(Boolean).join(" ") };
  }
  return { id: "console", group: "Console settings", label: p.slice(1).join(" ") };
}

/** afterLoad reads the console as the file leaves it. */
function afterLoad(l: Lookup, changes: SceneChange[]): Lookup {
  const to = new Map(changes.map((c) => [c.addr, c.after]));
  return {
    text: (a) => to.get(a) ?? l.text(a),
    value: (a) => {
      const v = to.get(a);
      if (v === undefined) return l.value(a);
      if (a === "/config/routing/routswitch") return v === "PLAY" ? 1 : 0;
      return v !== "" && !a.endsWith("/name") && Number.isFinite(Number(v)) ? Number(v) : v;
    },
  };
}

/** previewOf sorts what a scene file would change; l reads the console as it is now. */
export function previewOf(l: Lookup, changes: SceneChange[]): Preview {
  const names = new Map<string, string>(); // strips the file renames
  for (const c of changes) {
    const strip = c.addr.endsWith("/config/name") ? stripOf(c.addr) : undefined;
    if (strip) names.set(strip.path, c.after.trim());
  }
  const then = afterLoad(l, changes);
  /** what a headamp feeds once the file is loaded: "Local 5 · Ch 05 Overhead" */
  const input = (addr: string) => {
    const port = headampPort(Number(addr.split("/")[2]));
    return port ? [portLabel(port), channelsOnPort(then, port).join(", ")].filter(Boolean).join(" · ") : addr;
  };
  const groups = new Map<string, Group>();
  const hits = { on: [] as string[], off: [] as string[], unmuted: [] as string[], muted: [] as string[], patch: [] as string[], fx: [] as string[] };
  const faders: { up: number; text: string }[] = [];
  const gains: { up: number; text: string }[] = [];
  for (const c of changes) {
    const { id, group, label } = place(l, c, names);
    const item = { label, before: valueText(c, c.before), after: valueText(c, c.after) };
    let g = groups.get(id);
    if (!g) groups.set(id, (g = { id, label: group, items: [] }));
    g.items.push(item);

    // at the top a strip goes by the name it will have: one arrow a line
    const strip = stripOf(c.addr);
    const who = strip ? `${strip.label} ${stripName(then, strip.path)}`.trim() : label;
    const arrow = `${item.before} → ${item.after}`;
    const up = db(c.after) - db(c.before);
    if (/^\/headamp\/\d+\/phantom$/.test(c.addr)) (c.after === "ON" ? hits.on : hits.off).push(input(c.addr));
    else if (/^\/headamp\/\d+\/gain$/.test(c.addr)) {
      if (up >= LOUDER) gains.push({ up, text: `${input(c.addr)}: ${arrow}` });
    } else if (isMute(c.addr)) (c.after === "ON" ? hits.unmuted : hits.muted).push(who);
    else if (isFader(c.addr)) {
      if (up >= LOUDER) faders.push({ up, text: `${who}: ${arrow}` });
    } else if (isPatch(c.addr)) hits.patch.push(`${who}: ${arrow}`);
    else if (/^\/fx\/\d\/type$/.test(c.addr)) hits.fx.push(`${group}: ${arrow}`);
  }
  const biggest = (a: { up: number; text: string }[]) => a.sort((x, y) => y.up - x.up).map((x) => x.text);
  const highlights: Highlight[] = [
    { label: "+48 V turned on", hot: true, items: hits.on },
    { label: "+48 V turned off", hot: true, items: hits.off },
    { label: `Preamps up ${LOUDER} dB or more`, hot: true, items: biggest(gains) },
    { label: `Faders up ${LOUDER} dB or more`, hot: true, items: biggest(faders) },
    { label: "Unmuted", hot: true, items: hits.unmuted },
    { label: "Muted", hot: false, items: hits.muted },
    { label: "Patch", hot: false, items: hits.patch },
    { label: "Effects replaced", hot: false, items: hits.fx },
  ].filter((h) => h.items.length);
  const order = (id: string) => {
    const i = ALL_STRIPS.findIndex((s) => s.path === id);
    if (i >= 0) return i;
    return id.startsWith("/fx/") ? 100 + Number(id.slice(4)) : 200 + ["headamp", "routing", "console"].indexOf(id);
  };
  return { count: changes.length, highlights, groups: [...groups.values()].sort((a, b) => order(a.id) - order(b.id)) };
}
