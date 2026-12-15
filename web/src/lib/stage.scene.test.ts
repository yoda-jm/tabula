// The engineer's own corrected scene, "Patch inge": the wizard, given only
// its patch (instrument and mic per channel), must find nothing to correct
// in it and propose the same starting points.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { guessProfile } from "./guided";
import { checkStage, guessMic, presetFor, type StageBus, type StageChannel } from "./stage";

const FIELDS: [RegExp, string[]][] = [
  [/^\/ch\/\d\d\/gate$/, ["on", "mode", "thr", "range", "attack", "hold", "release", "keysrc"]],
  [/\/(gate|dyn)\/filter$/, ["on", "type", "f"]],
  [/\/dyn$/, ["on", "mode", "det", "env", "thr", "ratio", "knee", "mgain", "attack", "hold", "release", "pos", "keysrc", "mix", "auto"]],
  [/\/eq\/\d$/, ["type", "f", "g", "q"]],
  [/^\/ch\/\d\d\/preamp$/, ["trim", "invert", "hpon", "hpslope", "hpf"]],
  [/\/config$/, ["name", "icon", "color", "source"]],
  [/^\/headamp\/\d+$/, ["gain", "phantom"]],
];

/** scene reads a scene file into "address → value as written". */
function scene(text: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const line of text.split("\n")) {
    if (!line.startsWith("/")) continue;
    const words = line.match(/"[^"]*"|\S+/g) ?? [];
    const node = words.shift()!;
    const names = FIELDS.find(([re]) => re.test(node))?.[1];
    if (!names) continue;
    names.forEach((n, i) => words[i] !== undefined && out.set(`${node}/${n}`, words[i].replace(/^"|"$/g, "")));
  }
  return out;
}

/** hz reads a frequency as a scene writes it: "403.7", "2k99", "10k02". */
const hz = (t: string) => (t.includes("k") ? Number(t.replace("k", ".")) * 1000 : Number(t));
const octaves = (a: number, b: number) => Math.abs(Math.log2(a / b));

const v = scene(readFileSync(join(__dirname, "../../../testdata/scenes/patch-inge.scn"), "utf8"));
const strips = Array.from({ length: 15 }, (_, i) => `/ch/${String(i + 1).padStart(2, "0")}`);
const SWITCHES: Record<string, string[]> = { "/ch/01": ["contour"], "/ch/12": ["pad"], "/ch/13": ["presence"] };
const stage: StageChannel[] = strips.map((strip) => {
  const name = v.get(`${strip}/config/name`)!;
  return { strip, name, profile: guessProfile(name), mic: guessMic(name), switches: SWITCHES[strip] };
});
const buses: StageBus[] = Array.from({ length: 16 }, (_, i) => `/bus/${String(i + 1).padStart(2, "0")}`)
  .map((path) => ({ path, name: v.get(`${path}/config/name`) ?? "" }))
  .filter((b) => b.name);

describe("the engineer's corrected scene", () => {
  it("reads its patch from the names", () => {
    expect(stage.every((c) => c.mic)).toBe(true);
    expect(stage.map((c) => c.profile)).toEqual(["kick", "kick", "snare", "snarebot", "hihat", "toms", "toms", "toms", "overheads", "overheads", "bass", "bass", "eguitar", "eguitar", "vocal"]);
  });

  it("breaks none of the stage rules", () => {
    expect(checkStage((a) => v.get(a), stage, buses)).toEqual([]);
  });

  it("has the starting points the wizard proposes", () => {
    stage.forEach((c, i) => {
      const p = presetFor(c, stage);
      const at = `${c.strip} ${c.name}`;
      // headamp, polarity, filters
      // a starting gain, within 3 dB: it is set at the soundcheck
      expect(Math.abs(Number(v.get(`/headamp/${String(i).padStart(3, "0")}/gain`)) - p.gain!), at + " gain").toBeLessThanOrEqual(3);
      expect(v.get(`/headamp/${String(i).padStart(3, "0")}/phantom`) === "ON", at).toBe(p.phantom);
      expect(v.get(`${c.strip}/preamp/invert`) === "ON", at).toBe(p.invert);
      expect(octaves(Number(v.get(`${c.strip}/preamp/hpf`)), p.lowcut), at + " low cut").toBeLessThan(0.3);
      const bands = [1, 2, 3, 4].map((n) => ({ type: v.get(`${c.strip}/eq/${n}/type`)!, f: hz(v.get(`${c.strip}/eq/${n}/f`)!), g: Number(v.get(`${c.strip}/eq/${n}/g`)) }));
      const cut = bands.find((b) => b.type === "HCut");
      expect(!!cut, at + " high cut").toBe(!!p.highcut);
      if (cut) expect(octaves(cut.f, p.highcut), at + " high cut").toBeLessThan(0.1);
      // every move proposed is in the scene, and nothing else is
      const moved = bands.filter((b) => b.type !== "HCut" && b.type !== "LCut" && b.g !== 0);
      expect(moved.length, at + " EQ").toBe(p.eq.length);
      for (const m of p.eq) expect(moved.some((b) => b.g === m.g && octaves(b.f, m.f) < 0.34), `${at} ${m.f} Hz`).toBe(true);
      // dynamics
      expect(v.get(`${c.strip}/gate/on`) === "ON", at + " gate").toBe(!!p.gate);
      expect(v.get(`${c.strip}/dyn/on`) === "ON", at + " comp").toBe(!!p.comp);
      if (p.gate?.key) {
        expect(v.get(`${c.strip}/gate/filter/type`), at).toBe(p.gate.key.type);
        expect(octaves(hz(v.get(`${c.strip}/gate/filter/f`)!), p.gate.key.f), at + " key").toBeLessThan(0.17);
      }
      if (p.comp) {
        expect(v.get(`${c.strip}/dyn/ratio`), at).toBe(p.comp.ratio);
        expect(v.get(`${c.strip}/dyn/det`), at).toBe(p.comp.det);
        expect(Math.abs(Number(v.get(`${c.strip}/dyn/attack`)) - p.comp.attack), at + " attack").toBeLessThanOrEqual(5);
      }
    });
  });
});
