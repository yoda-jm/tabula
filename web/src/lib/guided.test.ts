import { describe, expect, it } from "vitest";
import { PRESETS, PROFILES, PeakWindow, STEPS, formatGain, gainState, guessProfile, lineCheck, plan, report, screenKey, suggestGain, summarize } from "./guided";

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

  it("plans the line check first, the empty room, then channel by channel", () => {
    const s = plan(["/ch/01", "/ch/02"], ["save", "gain", "linecheck", "ringout", "lowcut"]);
    expect(s.map(screenKey)).toEqual([
      "linecheck:/ch/01",
      "linecheck:/ch/02",
      "ringout",
      "gain:/ch/01",
      "lowcut:/ch/01",
      "gain:/ch/02",
      "lowcut:/ch/02",
      "save",
    ]);
    expect(plan(["/ch/01", "/ch/02"], ["gain", "lowcut"], true).map(screenKey)).toEqual(["gain:/ch/01", "gain:/ch/02", "lowcut:/ch/01", "lowcut:/ch/02"]);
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
    expect(r).toContain("to redo  Gain · Voix: singer louder at the show");
    expect(r).toContain("not done  Save");
  });
});
