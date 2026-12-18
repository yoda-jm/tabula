import { describe, expect, it } from "vitest";
import { matcher, PRESETS_DATA as P } from "./presets";

// pkg/guided checks the same file on the Go side (go test ./pkg/guided).
describe("the presets", () => {
  it("matches names as the file says", () => {
    const m = matcher({ contains: ["tom", "snare+bot"], words: ["oh", "di"] });
    expect(["Tom1", "Toms", "OH L", "OH1", "Bass DI", "SnareBot", "Snare bottom"].map(m)).toEqual(Array(7).fill(true));
    expect(["John", "Diane", "Bot snare"].map(m)).toEqual([false, false, false]);
  });

  it("refers only to ids it defines", () => {
    const instruments = P.instruments.map((i) => i.id);
    const mics = P.mics.map((m) => m.id);
    const comps = Object.keys(P.compressors);
    for (const r of P.recogniseInstruments) expect(instruments, r.instrument).toContain(r.instrument);
    for (const i of P.instruments) {
      for (const id of i.mostUsedMics) expect(mics, `${i.id}: ${id}`).toContain(id);
      for (const m of i.moves) expect(["mic", "di", ...mics], `${i.id} ${m.source}`).toContain(m.source);
      for (const s of Object.keys(i.filters)) expect(["mic", "di"], `${i.id} ${s}`).toContain(s);
      if (i.gate) expect(Object.keys(P.gates), i.gate).toContain(i.gate);
      if (i.compressor) expect(comps, i.compressor).toContain(i.compressor);
    }
    for (const b of P.buses) expect(comps, b.compressor).toContain(b.compressor);
  });

  it("keeps the moves gentle and the ratios the console knows", () => {
    for (const i of P.instruments) for (const m of i.moves) expect(Math.abs(m.gainDb), `${i.id} ${m.freqHz}`).toBeLessThanOrEqual(3);
    const ratios = ["1.1", "1.3", "1.5", "2.0", "2.5", "3.0", "4.0", "5.0", "7.0", "10", "20", "100"];
    for (const [id, c] of Object.entries(P.compressors)) expect(ratios, id).toContain(c.ratio);
  });
});
