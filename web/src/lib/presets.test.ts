import { describe, expect, it } from "vitest";
import { PROFILES } from "./guided";
import { list, matcher, table, tables } from "./presets";
import { COMPS, GATES, SOURCE_MICS } from "./stage";

describe("the presets page", () => {
  it("reads Markdown tables under their heading", () => {
    const t = tables("# A\n\ntext\n\n| Id | Name |\n| --- | --- |\n| x | One, two |\n| y | |\n\n## B\n| K |\n|---|\n| 1 |\n");
    expect(t.get("A")).toEqual([
      { Id: "x", Name: "One, two" },
      { Id: "y", Name: "" },
    ]);
    expect(t.get("B")).toEqual([{ K: "1" }]);
    expect(list("a, b ,-, ")).toEqual(["a", "b"]);
    expect(() => table("No such table")).toThrow(/no table/);
  });

  it("matches names as the page says", () => {
    const m = matcher(["tom", "snare+bot"], ["oh", "di"]);
    expect(["Tom1", "Toms", "OH L", "OH1", "Bass DI", "SnareBot", "Snare bottom"].map(m)).toEqual(Array(7).fill(true));
    expect(["John", "Diane", "Bot snare"].map(m)).toEqual([false, false, false]);
  });

  it("refers only to ids it defines", () => {
    const instruments = new Set(PROFILES.map((p) => p.id));
    const mics = new Set(SOURCE_MICS.map((m) => m.id));
    for (const r of table("Recognising the instrument from the channel name")) expect(instruments, r.Instrument).toContain(r.Instrument);
    for (const r of table("Recognising the mic from the channel name")) expect(mics, r.Mic).toContain(r.Mic);
    for (const r of table("Switches on the mic")) expect(mics, r.Mic).toContain(r.Mic);
    for (const r of table("Most used mics")) {
      expect(instruments, r.Instrument).toContain(r.Instrument);
      for (const id of list(r.Mics)) expect(mics, `${r.Instrument}: ${id}`).toContain(id);
    }
    for (const r of [...table("Filters"), ...table("Moves")]) {
      expect(instruments, r.Instrument).toContain(r.Instrument);
      expect(["mic", "di", ...mics], `${r.Instrument} ${r.Source}`).toContain(r.Source);
    }
    for (const r of table("Per instrument")) {
      expect(instruments, r.Instrument).toContain(r.Instrument);
      if (r.Gate) expect(Object.keys(GATES), r.Gate).toContain(r.Gate);
      if (r.Compressor) expect(Object.keys(COMPS), r.Compressor).toContain(r.Compressor);
    }
    for (const r of table("Buses")) expect(Object.keys(COMPS), r.Compressor).toContain(r.Compressor);
    for (const m of SOURCE_MICS) expect(["dynamic", "condenser", "boundary", "di"], m.id).toContain(m.type);
  });

  it("keeps the moves gentle and the ratios the console knows", () => {
    for (const r of table("Moves")) expect(Math.abs(Number(r.Gain)), `${r.Instrument} ${r.Freq}`).toBeLessThanOrEqual(3);
    const ratios = ["1.1", "1.3", "1.5", "2.0", "2.5", "3.0", "4.0", "5.0", "7.0", "10", "20", "100"];
    for (const [id, c] of Object.entries(COMPS)) expect(ratios, id).toContain(c.ratio);
  });
});
