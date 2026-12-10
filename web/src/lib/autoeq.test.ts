import { describe, expect, it } from "vitest";
import { RtaAverage, TARGETS, deviation, fitEq, qFor, smooth } from "./autoeq";
import { bandDb } from "./eq";
import { MICS, curveAt, micById, parseCalibration } from "./mics";

const freq = (i: number) => 1250 * Math.pow(2, (i - 60) / 10);
const bands = Array.from({ length: 100 }, (_, i) => i);

describe("mics", () => {
  it("knows measurement and vocal mics, each with a source and a usable band", () => {
    expect(MICS.filter((m) => m.kind === "measure").length).toBeGreaterThanOrEqual(4);
    expect(MICS.filter((m) => m.kind === "vocal").length).toBeGreaterThanOrEqual(4);
    for (const m of MICS) {
      expect(m.source.url).toMatch(/^https:\/\//);
      expect(m.usable[0]).toBeLessThan(m.usable[1]);
      expect(Math.abs(curveAt(m.curve, 1000))).toBeLessThanOrEqual(0.5);
    }
    expect(micById("sm58").usable).toEqual([150, 8000]);
  });
  it("interpolates a curve on a log axis", () => {
    const c: [number, number][] = [
      [100, 0],
      [1000, 10],
    ];
    expect(curveAt(c, 50)).toBe(0);
    expect(curveAt(c, Math.sqrt(100 * 1000))).toBeCloseTo(5);
    expect(curveAt(c, 5000)).toBe(10);
  });
  it("reads a calibration file as REW does", () => {
    const text = '"Sens Factor =-1.42dB, SERNO: 7001234"\n* comment\n20.0 -1.5 0\n1000\t0.0\n10000,1.2\n';
    expect(parseCalibration(text)).toEqual([
      [20, -1.5],
      [1000, 0],
      [10000, 1.2],
    ]);
    expect(parseCalibration("nothing here")).toBeNull();
  });
});

describe("auto EQ on pink noise", () => {
  it("averages frames as powers", () => {
    const a = new RtaAverage();
    a.push([-20, -40]);
    a.push([-20, -40]);
    expect(a.mean()[0]).toBeCloseTo(-20);
    expect(a.count).toBe(2);
  });
  it("smooths a lone band", () => {
    const v = bands.map((i) => (i === 50 ? -10 : -40));
    expect(smooth(v)[50]).toBeLessThan(-15);
    expect(smooth(v)[20]).toBeCloseTo(-40);
  });
  it("takes the mic out and keeps to its usable band", () => {
    const sm58 = micById("sm58");
    const heard = bands.map((i) => -30 + curveAt(sm58.curve, freq(i)));
    const dev = deviation(heard, freq, (f) => curveAt(sm58.curve, f), sm58.usable, TARGETS.flat.at);
    const inside = dev.filter(Number.isFinite);
    expect(Math.max(...inside.map(Math.abs))).toBeLessThan(1);
    expect(dev[10]).toBeNaN(); // 39 Hz, below 150 Hz
    expect(dev[95]).toBeNaN(); // 14 kHz
  });
  it("cuts a broad bump and leaves a flat response alone", () => {
    const bump = { type: "PEQ", freq: 125, gain: 8, q: 1 };
    const heard = bands.map((i) => -30 + bandDb(bump, freq(i)));
    const dev = deviation(heard, freq, () => 0, [25, 12000], TARGETS.flat.at);
    const { bands: eq, left } = fitEq(dev, freq, 4);
    expect(eq.length).toBeGreaterThanOrEqual(1);
    expect(eq[0].gain).toBeLessThan(-4);
    expect(eq[0].freq).toBeGreaterThan(90);
    expect(eq[0].freq).toBeLessThan(180);
    expect(Math.max(...left.filter(Number.isFinite).map(Math.abs))).toBeLessThan(3.5);
    const flat = deviation(bands.map(() => -30), freq, () => 0, [25, 12000], TARGETS.flat.at);
    expect(fitEq(flat, freq, 4).bands).toEqual([]);
  });
  it("boosts a dip no more than 3 dB", () => {
    const dip = { type: "PEQ", freq: 2800, gain: -10, q: 2 };
    const dev = deviation(bands.map((i) => -30 + bandDb(dip, freq(i))), freq, () => 0, [25, 12000], TARGETS.flat.at);
    const { bands: eq } = fitEq(dev, freq, 1);
    expect(eq[0].gain).toBeLessThanOrEqual(3);
    expect(eq[0].gain).toBeGreaterThan(0);
  });
  it("keeps to +3 dB for all the bands together", () => {
    const sag = bands.map((i) => -30 + (freq(i) > 2000 && freq(i) < 8000 ? -8 : 0));
    const dev = deviation(sag, freq, () => 0, [25, 12000], TARGETS.flat.at);
    const { bands: eq } = fitEq(dev, freq, 4);
    const total = (f: number) => eq.reduce((s, b) => s + bandDb(b, f), 0);
    for (const f of [2500, 3500, 5000, 7000]) expect(total(f)).toBeLessThanOrEqual(3.6);
  });
  it("does not fill a roll-off at either end", () => {
    const heard = bands.map((i) => -30 + (freq(i) < 60 ? -8 : 0) + (freq(i) > 9000 ? -6 : 0));
    const dev = deviation(heard, freq, () => 0, [25, 12000], TARGETS.flat.at);
    expect(fitEq(dev, freq, 4).bands).toEqual([]);
  });
  it("gives the Q of a bell as wide as asked", () => {
    expect(qFor(1)).toBeCloseTo(1.41, 1);
    expect(qFor(2)).toBeCloseTo(0.67, 1);
  });
});
