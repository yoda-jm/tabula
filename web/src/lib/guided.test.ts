import { describe, expect, it } from "vitest";
import { PEAK_FALL, PEAK_HOLD_MS, PRESETS, PROFILES, PeakHold, PeakWindow, RING_FRAMES, RingWatch, STEPS, findRing, formatGain, gainState, guessProfile, hz, lineCheck, planCut, plan, report, screenKey, suggestGain, summarize, rtaTop, crewOf, type StepId } from "./guided";

describe("guided soundcheck", () => {
  it("guesses profiles from the channel names, French and English", () => {
    expect(guessProfile("Kick In")).toBe("kick");
    expect(guessProfile("GC")).toBe("kick");
    expect(guessProfile("Caisse claire")).toBe("snare");
    expect(guessProfile("Voix Lead")).toBe("vocal");
    expect(guessProfile("Chœur 2")).toBe("backing");
    expect(guessProfile("Basse")).toBe("bass");
    expect(guessProfile("Guitare Acc")).toBe("aguitar");
    expect(guessProfile("Guitare Elec")).toBe("eguitar");
    expect(guessProfile("Cajon")).toBe("percussion");
    expect(guessProfile("OH L")).toBe("overheads");
    expect(guessProfile("Piano")).toBe("keys");
    expect(guessProfile("Vx Theo")).toBe("vocal");
    expect(guessProfile("Ukulele")).toBe("aguitar");
    expect(guessProfile("")).toBe("other");
    expect(guessProfile("-")).toBe("other");
    expect(guessProfile("Thing")).toBe("other");
  });

  it("keeps every profile's gain target within 10-15 dB under clipping", () => {
    PROFILES.forEach((p) => expect(p.peak).toBeGreaterThanOrEqual(-15));
    PROFILES.forEach((p) => expect(p.peak).toBeLessThanOrEqual(-10));
  });

  it("plans the line check, the PA, each vocal mic rung out, then channel by channel", () => {
    const s = plan(["/ch/01", "/ch/02", "/ch/12"], ["save", "gain", "linecheck", "ringout", "ringfoh", "ringall", "foh", "lowcut"], false, ["/ch/12", "/ch/20"]);
    expect(s.map(screenKey)).toEqual([
      "linecheck:/ch/01",
      "linecheck:/ch/02",
      "linecheck:/ch/12",
      "foh",
      "ringfoh:/ch/12",
      "ringout:/ch/12",
      "ringall",
      "gain:/ch/01",
      "lowcut:/ch/01",
      "gain:/ch/02",
      "lowcut:/ch/02",
      "gain:/ch/12",
      "lowcut:/ch/12",
      "save",
    ]);
    expect(plan(["/ch/01", "/ch/02"], ["gain", "lowcut"], true).map(screenKey)).toEqual(["gain:/ch/01", "gain:/ch/02", "lowcut:/ch/01", "lowcut:/ch/02"]);
    expect(plan(["/ch/01"], ["ringfoh", "ringout", "ringall"], false, []).map(screenKey)).toEqual([]);
    expect(plan(["/ch/11", "/ch/12"], ["ringfoh", "ringout"], true, ["/ch/11", "/ch/12"]).map(screenKey)).toEqual(["ringfoh:/ch/11", "ringfoh:/ch/12", "ringout:/ch/11", "ringout:/ch/12"]);
  });

  it("has presets made of known steps, the full one with every step", () => {
    const ids = STEPS.map((s) => s.id);
    PRESETS.forEach((p) => p.steps.forEach((s) => expect(ids).toContain(s)));
    expect(PRESETS.find((p) => p.id === "full")!.steps).toEqual(ids);
  });

  it("tells a line found, waiting, or heard on another channel", () => {
    expect(lineCheck(-20, [{ strip: "/ch/02", peak: -80 }])).toEqual({ state: "ok", others: [] });
    expect(lineCheck(-90, [{ strip: "/ch/02", peak: -80 }])).toEqual({ state: "waiting", others: [] });
    expect(lineCheck(-Infinity, [{ strip: "/ch/02", peak: -12 }])).toEqual({ state: "elsewhere", others: ["/ch/02"] });
    expect(lineCheck(-20, [{ strip: "/ch/02", peak: -30 }]).others).toEqual(["/ch/02"]);
  });

  it("keeps the loudest peak and the average of the last minute", () => {
    const w = new PeakWindow(60_000);
    w.push(-10, 0);
    w.push(-20, 1000);
    w.push(-20, 2000);
    expect(w.peak).toBe(-10);
    expect(w.average).toBeGreaterThan(-20);
    expect(w.average).toBeLessThan(-10);
    expect(w.heardFor()).toBe(2);
    w.push(-30, 61_500); // the -10 at 0 is out of the window
    expect(w.peak).toBe(-20);
    w.clear();
    expect(w.peak).toBe(-Infinity);
    expect(w.average).toBe(-Infinity);
  });

  it("places a peak against the target and suggests the headamp gain", () => {
    expect(gainState(-Infinity, -12)).toBe("none");
    expect(gainState(-24, -12)).toBe("low");
    expect(gainState(-13, -12)).toBe("ok");
    expect(gainState(-4, -12)).toBe("high");
    expect(suggestGain(30, -24, -12)).toBe(42);
    expect(suggestGain(30, -4.3, -12)).toBe(22.5);
    expect(suggestGain(30, -12.2, -12)).toBeNull();
    expect(suggestGain(55, -30, -12)).toBe(60);
    expect(suggestGain(30, -Infinity, -12)).toBeNull();
    expect(formatGain(22.5)).toBe("+22.5");
    expect(formatGain(-4)).toBe("-4.0");
    expect(formatGain(0)).toBe("0.0");
  });

  it("counts outcomes and writes a report", () => {
    const s = plan(["/ch/01"], ["linecheck", "gain", "save"]);
    const outcomes = { "linecheck:/ch/01": "done" as const, "gain:/ch/01": "redo" as const };
    expect(summarize(s, outcomes)).toEqual({ done: 1, skipped: 0, redo: 1, open: 1 });
    const r = report(s, outcomes, { "gain:/ch/01": "singer louder at the show" }, () => "Voix", new Date(0));
    expect(r).toContain("done  Line check · Voix");
    expect(r).toContain("to redo  Gain with the musician · Voix: singer louder at the show");
    expect(r).toContain("not done  Save");
  });
});

describe("ringing out", () => {
  const freq = (i: number) => 1250 * Math.pow(2, (i - 60) / 10);
  const flat = () => Array.from({ length: 100 }, () => -40);

  it("finds a narrow ring, not a broad hump", () => {
    const v = flat();
    v[64] = -18; // ~1.65 kHz
    const r = findRing(v, freq)!;
    expect(r.band).toBe(64);
    expect(r.above).toBeCloseTo(22);
    const hump = flat().map((x, i) => x + 20 * Math.exp(-((i - 50) ** 2) / 200));
    expect(findRing(hump, freq)).toBeNull();
    const low = flat();
    low[5] = -10; // under RING_LOW
    expect(findRing(low, freq)).toBeNull();
  });

  it("confirms a ring held a few frames", () => {
    const w = new RingWatch();
    const r = { band: 64, freq: 1650, level: -18, above: 20 };
    for (let i = 1; i < RING_FRAMES; i++) expect(w.push(r)).toBeNull();
    expect(w.push({ ...r, band: 65 })).not.toBeNull();
    expect(w.push(null)).toBeNull();
    expect(w.push(r)).toBeNull();
  });

  it("plans a cut: a free band, deeper at the same place, none when full", () => {
    const bands = [
      { n: 1, type: "LShv", freq: 80, gain: 0 },
      { n: 2, type: "PEQ", freq: 160, gain: 0 },
      { n: 3, type: "PEQ", freq: 500, gain: 0 },
      { n: 4, type: "PEQ", freq: 2000, gain: 0 },
      { n: 5, type: "PEQ", freq: 5000, gain: 0 },
      { n: 6, type: "HShv", freq: 10000, gain: 0 },
    ];
    expect(planCut(bands, 2500)).toEqual({ n: 2, freq: 2500, gain: -6, q: 8, deeper: false });
    const cut = bands.map((b) => (b.n === 2 ? { ...b, freq: 2500, gain: -6 } : b));
    expect(planCut(cut, 2600)).toEqual({ n: 2, freq: 2500, gain: -9, q: 8, deeper: true });
    expect(planCut(cut, 630)!.n).toBe(3);
    expect(planCut(bands.map((b) => (b.n === 2 ? { ...b, freq: 2500, gain: -12 } : b)), 2500)).toBeNull();
    expect(planCut(bands.map((b, i) => ({ ...b, freq: 100 * (i + 1) * 7, gain: -3 })), 50)).toBeNull();
    expect(hz(630)).toBe("630 Hz");
    expect(hz(2512)).toBe("2.5 kHz");
  });

});

describe("ring-out analyser", () => {
  it("holds a peak, then lets it fall", () => {
    const h = new PeakHold();
    h.push([-40, -30], 0);
    expect(h.push([-60, -50], 100)).toEqual([-40, -30]);
    expect(h.peak(0, PEAK_HOLD_MS + 1000)).toBeCloseTo(-40 - PEAK_FALL);
    expect(h.push([-20, -70], PEAK_HOLD_MS + 1000)[0]).toBe(-20);
  });
  it("keeps a steady scale above the loudest peak", () => {
    expect(rtaTop(NaN, -20)).toBe(-12);
    expect(rtaTop(-12, -22)).toBe(-12);
    expect(rtaTop(-12, -10)).toBe(-6);
    expect(rtaTop(-12, -40)).toBe(-30);
    expect(rtaTop(-6, -30)).toBe(-24);
    expect(rtaTop(-12, 5)).toBe(0);
    expect(rtaTop(-12, NaN)).toBe(-12);
  });
});

describe("crewOf", () => {
  it("tells the steps done alone from those with the musicians", () => {
    expect(["linecheck", "foh", "ringfoh", "ringout", "ringall", "save"].map((s) => crewOf(s as StepId))).toEqual(Array(6).fill("alone"));
    expect(["gain", "lowcut", "eq", "dynamics", "monitors", "band"].map((s) => crewOf(s as StepId))).toEqual(Array(6).fill("band"));
  });
});
