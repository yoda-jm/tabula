import { describe, expect, it } from "vitest";
import type { Lookup } from "./routing";
import { previewOf } from "./scenechanges";
import type { SceneChange } from "./scenechanges";

const NAMES: Record<string, string> = { "/ch/01/config/name": "Kick", "/bus/03/config/name": "Theo IEM", "/ch/02/config/name": "" };
const l: Lookup = { text: () => undefined, value: (a) => NAMES[a] };
const change = (addr: string, before: string, after: string, more: Partial<SceneChange> = {}): SceneChange => ({ addr, before, after, ...more });

/** one item of the only group. */
const item = (c: SceneChange) => {
  const { label, before, after } = previewOf(l, [c]).groups[0].items[0];
  return `${label}: ${before} → ${after}`;
};

describe("what a scene file changes", () => {
  it("says nothing when nothing changes", () => {
    expect(previewOf(l, [])).toEqual({ count: 0, highlights: [], groups: [] });
  });

  it("puts first what can hurt or silence a show", () => {
    const p = previewOf(l, [
      change("/ch/01/mix/on", "OFF", "ON"),
      change("/ch/02/mix/on", "ON", "OFF"),
      change("/ch/01/mix/fader", "-10.0", "-3.0"),
      change("/main/st/mix/fader", "-oo", "0.0"),
      change("/ch/02/mix/fader", "0.0", "-oo"),
      change("/bus/03/mix/fader", "-5.0", "0.0"), // under 6 dB
      change("/ch/01/mix/03/on", "OFF", "ON"), // a send, not the channel's mute
      change("/ch/01/config/source", "1", "33"),
      change("/fx/1/type", "HALL", "PLAT"),
      change("/headamp/000/gain", "+12.0", "+40.0", { unit: "dB" }),
      change("/headamp/001/gain", "+40.0", "+12.0", { unit: "dB" }),
      change("/headamp/000/phantom", "OFF", "ON"),
      change("/headamp/032/phantom", "ON", "OFF"),
      change("/outputs/main/01/src", "4", "1"),
    ]);
    expect(p.count).toBe(14);
    const by = Object.fromEntries(p.highlights.map((h) => [h.label, h.items]));
    expect(by).toEqual({
      "+48 V turned on": ["Local 1"],
      "+48 V turned off": ["AES50 A 1"],
      "Preamps up 6 dB or more": ["Local 1: +12.0 dB → +40.0 dB"],
      "Faders up 6 dB or more": ["LR: -oo → 0.0", "Ch 01 Kick: -10.0 → -3.0"], // the biggest first
      Unmuted: ["Ch 01 Kick"],
      Muted: ["Ch 02"],
      Patch: ["Ch 01 Kick: In 01 → Aux 1", "Output 1: MixBus 01 → Main L"],
      "Effects replaced": [expect.stringContaining("→")],
    });
    expect(p.groups.map((g) => g.label)).toEqual([
      "Ch 01 Kick",
      "Ch 02",
      "Bus 03 Theo IEM",
      "LR",
      "Effect 1",
      "Preamps",
      "Routing and outputs",
    ]);
  });

  it("names a renamed strip by both names", () => {
    expect(previewOf(l, [change("/ch/01/config/name", "Kick", "Hang")]).groups[0].label).toBe("Ch 01 Kick → Hang");
    expect(previewOf(l, [change("/ch/02/config/name", "", "Hang")]).groups[0].label).toBe("Ch 02 (no name) → Hang");
  });

  it("tells what a preamp feeds, as the file patches and names it", () => {
    const desk: Lookup = {
      text: (a) => (a === "/config/routing/IN/1-8" ? "AN1-8" : a === "/config/routing/routswitch" ? "REC" : undefined),
      value: (a) => ({ "/ch/01/config/source": 1, "/ch/01/config/name": "Kick", "/ch/05/config/source": 0 })[a],
    };
    const p = previewOf(desk, [
      change("/ch/01/config/name", "Kick", "Hang"),
      change("/ch/01/mix/on", "OFF", "ON"),
      change("/ch/05/config/name", "", "Ribbon"),
      change("/ch/05/config/source", "0", "5"),
      change("/headamp/000/phantom", "OFF", "ON"),
      change("/headamp/004/phantom", "OFF", "ON"),
    ]);
    expect(p.highlights[0].items).toEqual(["Local 1 · Ch 01 Hang", "Local 5 · Ch 05 Ribbon"]);
    expect(p.highlights[1].items).toEqual(["Ch 01 Hang"]);

    // the file switches the inputs to the playback patch
    const play = previewOf(desk, [
      change("/config/routing/routswitch", "REC", "PLAY"),
      change("/config/routing/PLAY/1-8", "CARD1-8", "A1-8"),
      change("/headamp/032/phantom", "OFF", "ON"),
    ]);
    expect(play.highlights[0].items).toEqual(["AES50 A 1 · Ch 01 Kick"]);
  });

  it("writes parameters and values for people", () => {
    expect(item(change("/ch/01/mix/03/level", "-oo", "-6.0", { unit: "dB" }))).toBe("To Bus 03 Theo IEM level: -oo → -6.0 dB");
    expect(item(change("/ch/01/eq/2/f", "496.6", "1k97", { unit: "Hz" }))).toBe("EQ 2 frequency: 496.6 Hz → 1k97");
    expect(item(change("/ch/01/mix/on", "ON", "OFF"))).toBe("Mute: on → muted");
    expect(item(change("/ch/01/gate/on", "ON", "OFF"))).toBe("Gate: ON → OFF");
    expect(item(change("/ch/01/dyn/thr", "0.0", "-20.0", { unit: "dB" }))).toBe("Compressor threshold: 0.0 dB → -20.0 dB");
    expect(item(change("/ch/01/dyn/keysrc", "0", "2"))).toBe("Compressor key source: self → In 02");
    expect(item(change("/ch/01/grp/dca", "%00000000", "%00000101"))).toBe("DCA groups: none → 1, 3");
    expect(item(change("/fx/1/par/01", "20", "50", { label: "Pre Delay", unit: "ms" }))).toBe("Pre Delay: 20 ms → 50 ms");
    expect(item(change("/config/chlink/9-10", "OFF", "ON"))).toBe("Link channels 9-10: OFF → ON");
    expect(item(change("/headamp/001/phantom", "ON", "OFF"))).toBe("Local 2 +48 V: ON → OFF");
  });
});
