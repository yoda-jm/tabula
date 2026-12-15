import { describe, expect, it } from "vitest";
import { busRole, checkStage, guessMic, micChoices, presetFor, tomKeys, type StageChannel } from "./stage";

// The patch of "Patch inge", the engineer's own.
const STAGE: StageChannel[] = [
  { strip: "/ch/01", name: "Kick In 91A", profile: "kick", mic: "beta91a", switches: ["contour"] },
  { strip: "/ch/02", name: "Kick Out D6", profile: "kick", mic: "d6" },
  { strip: "/ch/03", name: "SnareTop 56A", profile: "snare", mic: "beta56a" },
  { strip: "/ch/04", name: "Snare Bot", profile: "snarebot", mic: "e604" },
  { strip: "/ch/05", name: "HiHat", profile: "hihat", mic: "sm137" },
  { strip: "/ch/06", name: "Tom 1", profile: "toms", mic: "e604" },
  { strip: "/ch/07", name: "Tom 2", profile: "toms", mic: "e604" },
  { strip: "/ch/08", name: "Floor", profile: "toms", mic: "e604" },
  { strip: "/ch/09", name: "OH L", profile: "overheads", mic: "nt5" },
  { strip: "/ch/10", name: "OH R", profile: "overheads", mic: "nt5" },
  { strip: "/ch/11", name: "Bass Amp", profile: "bass", mic: "m88" },
  { strip: "/ch/12", name: "Bass DI 133", profile: "bass", mic: "di-active", switches: ["pad"] },
  { strip: "/ch/13", name: "Gtr e906", profile: "eguitar", mic: "e906", switches: ["presence"] },
  { strip: "/ch/14", name: "Gtr SM57", profile: "eguitar", mic: "sm57" },
  { strip: "/ch/15", name: "Lead Vox", profile: "vocal", mic: "beta58a" },
];
const at = (strip: string) => presetFor(STAGE.find((c) => c.strip === strip)!, STAGE);

describe("stage presets", () => {
  it("offers the common mics first", () => {
    const k = micChoices("kick");
    expect(k.common.map((m) => m.id).slice(0, 3)).toEqual(["beta91a", "beta52a", "d6"]);
    expect(k.others.some((m) => m.id === "sm58")).toBe(true);
  });

  it("guesses the mic from the channel name", () => {
    expect(guessMic("Kick In 91A")).toBe("beta91a");
    expect(guessMic("SnareTop 56A")).toBe("beta56a");
    expect(guessMic("Bass DI 133")).toBe("di-active");
    expect(guessMic("Vox Beta58")).toBe("beta58a");
    expect(guessMic("Lead")).toBeUndefined();
  });

  it("deduces phantom and starting gain from the mic", () => {
    expect([at("/ch/01").phantom, at("/ch/01").gain]).toEqual([true, 20]);
    expect([at("/ch/02").phantom, at("/ch/02").gain]).toEqual([false, 30]);
    expect([at("/ch/12").phantom, at("/ch/12").gain]).toEqual([true, 15]);
    expect(presetFor({ strip: "/ch/20", name: "x", profile: "vocal" }, []).phantom).toBeNull();
  });

  it("keeps the D6 flat and the 91A's contour on the mic", () => {
    expect(at("/ch/02").eq).toEqual([]);
    expect(at("/ch/01").eq.map((m) => m.f)).toEqual([60]);
    expect(at("/ch/01").dropped.map((d) => d.move.f)).toEqual([400, 4000]);
    const flat91 = presetFor({ ...STAGE[0], switches: [] }, STAGE);
    expect(flat91.eq.map((m) => m.f)).toEqual([60]);
    expect(flat91.onMic[0]).toMatch(/contour/i);
  });

  it("adds only what the mic does not do", () => {
    expect(at("/ch/03").eq.map((m) => [m.f, m.g])).toEqual([[200, 2], [450, -2]]);
    expect(at("/ch/15").eq.map((m) => [m.f, m.g])).toEqual([[280, -2]]);
    expect(at("/ch/13").eq).toEqual([]);
    expect(at("/ch/13").highcut).toBe(9000);
    expect(at("/ch/12").eq.map((m) => m.f)).toEqual([300, 1800]);
    expect(at("/ch/12").highcut).toBe(7000);
    expect(at("/ch/04").invert).toBe(true);
  });

  it("thinks the dynamics for the stage", () => {
    expect(at("/ch/01").comp?.ratio).toBe("4.0");
    expect(at("/ch/02").comp).toBeNull();
    expect(at("/ch/01").gate?.key).toEqual({ type: "HC12", f: 100 });
    expect(at("/ch/03").gate).toBeNull();
    expect(at("/ch/03").comp?.attack).toBeGreaterThanOrEqual(10);
    expect(at("/ch/06").comp).toBeNull();
    expect([6, 7, 8].map((n) => at(`/ch/0${n}`).gate?.key?.f)).toEqual(tomKeys(3));
    expect(at("/ch/11").comp).toBeNull();
    expect(at("/ch/12").comp).toBeNull();
    expect(at("/ch/11").lowcut).toBe(80);
    expect(at("/ch/15").comp?.det).toBe("RMS");
    expect(at("/ch/13").comp).toBeNull();
  });

  it("tells the buses apart", () => {
    expect(["Drums", "Bass", "IEM Drums", "Gtr IEM", "Hall"].map(busRole)).toEqual(["drums", "bass", "iem", "iem", "other"]);
  });

  it("finds what breaks the stage rules", () => {
    const v: Record<string, string> = {
      "/ch/02/dyn/on": "ON",
      "/ch/03/gate/on": "ON",
      "/ch/06/gate/on": "ON",
      "/ch/06/gate/filter/on": "OFF",
      "/ch/11/dyn/on": "ON",
      "/bus/09/dyn/on": "ON",
      "/bus/09/dyn/ratio": "10",
      "/bus/09/dyn/thr": "-6.0",
    };
    const f = checkStage((a) => v[a], STAGE, [{ path: "/bus/09", name: "IEM Drums" }]);
    expect(f.map((x) => x.path)).toEqual(["/ch/02", "/ch/03", "/ch/06", "/ch/11", "/bus/09", "/ch/11"]);
  });
});

describe("the engineer's patch from its names", () => {
  it("guesses the instrument and the mic of every channel", async () => {
    const { guessProfile } = await import("./guided");
    const names = ["Kick In 91A", "Kick Out D6", "SnareTop 56A", "SnareBt e604", "HiHat SM137", "Tom 1 e604", "Tom 2 e604", "Floor e604", "OH L NT5", "OH R NT5", "Bass Amp M88", "Bass DI 133", "Gtr e906", "Gtr SM57", "Vox Beta58"];
    expect(names.map(guessProfile)).toEqual(STAGE.map((c) => c.profile));
    expect(names.map(guessMic)).toEqual(STAGE.map((c) => c.mic));
  });
});
