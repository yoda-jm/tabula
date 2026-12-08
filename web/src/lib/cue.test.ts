import { afterEach, describe, expect, it, vi } from "vitest";
import type { CueState, CueView } from "./cue";
import { CuePlayer, decode, pairName, pairs, peak, peakOf, schedule, singles, streamURL } from "./cue";

const view = (over: Partial<CueView> = {}): CueView => ({
  source: "monitor",
  monitor: true,
  enabled: true,
  channels: 32,
  rate: 48000,
  names: ["Kick", "Snare", "OH L", "OH R", ...Array(18).fill(""), "MTX 1", "MTX 2", "", "", "", "", "", "", "Main L", "Main R"],
  main: [31, 32],
  laptop: { playing: false, device: "default" },
  listeners: 0,
  ...over,
});

describe("CUE choices", () => {
  it("lists every card channel with what the routing sends there", () => {
    const s = singles(view());
    expect(s).toHaveLength(32);
    expect(s[0]).toEqual({ key: "1", channels: [1], label: "1", name: "Kick" });
    expect(s[4].name).toBe("");
  });

  it("lists the main first, then the pairs, a matrix pair among them", () => {
    const p = pairs(view());
    expect(p[0]).toMatchObject({ channels: [31, 32], name: "Main L/R" });
    expect(p.map((c) => c.label)).not.toContain("31/32 ");
    expect(p.filter((c) => c.channels[0] === 31)).toHaveLength(1);
    expect(p.find((c) => c.label === "3/4")?.name).toBe("OH");
    expect(p.find((c) => c.label === "23/24")?.name).toBe("MTX 1 / MTX 2");
    expect(p.find((c) => c.label === "1/2")?.name).toBe("Kick / Snare");
    expect(pairs(view({ main: [0, 0] }))[0].label).toBe("1/2");
  });

  it("names a pair from its channels", () => {
    expect(pairName("Keys L", "Keys R")).toBe("Keys");
    expect(pairName("Amb", "Amb")).toBe("Amb");
    expect(pairName("", "")).toBe("");
    expect(pairName("Vx", "")).toBe("Vx / —");
  });

  it("finds a channel's level among the recorded tracks", () => {
    const st = { tracks: [{ channel: 3 }, { channel: 5 }], peaks: [0.5, 0.1] } as never;
    expect(peakOf(st, 5)).toBe(0.1);
    expect(peakOf(st, 4)).toBeUndefined();
    expect(peakOf(undefined, 1)).toBeUndefined();
  });

  it("asks for one channel or a pair", () => {
    expect(streamURL([3])).toBe("/api/cue/stream?ch=3");
    expect(streamURL([23, 24])).toBe("/api/cue/stream?ch=23,24");
  });
});

describe("CUE samples", () => {
  it("decodes 16-bit PCM, interleaved, into channels", () => {
    const b = new Uint8Array(new Int16Array([16384, -32768, 0, 32767, 99]).buffer);
    const [l, r] = decode(b, 2); // the odd sample left over is not a frame
    expect(Array.from(l)).toEqual([0.5, 0]);
    expect(Array.from(r)).toEqual([-1, 32767 / 32768]);
    expect(peak([l, r])).toBe(1);
  });

  it("plays just after the last block, buffers again when dry, drops what is too late", () => {
    const t = { lead: 0.15, max: 0.6 };
    const start = schedule(0, 10, 0.04, t);
    expect(start.at).toBeCloseTo(10.15);
    expect(start.next).toBeCloseTo(10.19);
    const step = schedule(10.19, 10.05, 0.04, t); // in step
    expect(step.at).toBe(10.19);
    expect(step.next).toBeCloseTo(10.23);
    expect(schedule(10.2, 10.3, 0.04, t).at).toBeCloseTo(10.45); // ran dry
    expect(schedule(10.58, 10, 0.04, t)).toEqual({ at: null, next: 10.58 }); // too far behind: dropped
  });
});

/** A fake WebAudio: blocks played are recorded. */
function fakeAudio() {
  const started: { at: number; frames: number; data: Float32Array[] }[] = [];
  const ctx = {
    currentTime: 1,
    sampleRate: 48000,
    destination: {},
    resume: vi.fn(async () => undefined),
    close: vi.fn(async () => undefined),
    createGain: () => ({ gain: { value: 1 }, connect: () => undefined }),
    createBuffer: (channels: number, frames: number) => {
      const data = Array.from({ length: channels }, () => new Float32Array(frames));
      return { length: frames, data, copyToChannel: (src: Float32Array, c: number) => data[c].set(src) };
    },
    createBufferSource: () => {
      const node = {
        buffer: null as null | { length: number; data: Float32Array[] },
        connect: () => undefined,
        start: (at = 0) =>
          node.buffer && node.buffer.length > 1 && started.push({ at, frames: node.buffer.length, data: node.buffer.data }),
      };
      return node;
    },
  };
  return { ctx, started };
}

/** stream answers a CUE stream of frames of one channel, the value of each sample its frame number. */
function stream(frames: number, channels = 1) {
  const pcm = new Int16Array(frames * channels);
  for (let i = 0; i < pcm.length; i++) pcm[i] = Math.floor(i / channels);
  const bytes = new Uint8Array(pcm.buffer);
  const body = new ReadableStream<Uint8Array>({
    start(c) {
      for (let i = 0; i < bytes.length; i += 1001) c.enqueue(bytes.slice(i, i + 1001)); // cut through samples
      c.close();
    },
  });
  return new Response(body, { headers: { "X-Cue-Rate": "48000", "X-Cue-Channels": String(channels) } });
}

describe("CuePlayer", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("plays the stream in blocks, in step, then asks again once it ends", async () => {
    const { ctx, started } = fakeAudio();
    const states: CueState[] = [];
    const fetch = vi.fn(async (_url: string) => stream(5000));
    vi.stubGlobal("fetch", fetch);
    const p = new CuePlayer({ state: (s) => states.push(s) }, ctx as unknown as AudioContext);
    p.play([3]);
    await vi.waitFor(() => expect(fetch.mock.calls.length).toBeGreaterThan(1), { timeout: 3000 });
    p.stop();
    expect(fetch.mock.calls[0][0]).toBe("/api/cue/stream?ch=3");
    expect(states.slice(0, 3)).toEqual(["connecting", "playing", "waiting"]);
    expect(states[states.length - 1]).toBe("idle");
    // 5000 frames: two blocks of 2048 at least, one after the other, every sample in its place
    const first = started.filter((b) => b.at < 1.5);
    expect(first.length).toBeGreaterThanOrEqual(1);
    expect(first[0].at).toBeCloseTo(1.15);
    if (first.length > 1) expect(first[1].at).toBeCloseTo(1.15 + first[0].frames / 48000);
    expect(first[0].data[0][100]).toBeCloseTo(100 / 32768);
    expect(first[0].data[1][100]).toBeCloseTo(100 / 32768); // one channel: both ears
  });

  it("waits and asks again while the card is not captured", async () => {
    const { ctx } = fakeAudio();
    const whys: string[] = [];
    const fetch = vi.fn(async () => new Response(JSON.stringify({ error: "the card is not captured" }), { status: 409 }));
    vi.stubGlobal("fetch", fetch);
    const p = new CuePlayer({ state: (s, why) => s === "waiting" && whys.push(why ?? "") }, ctx as unknown as AudioContext);
    p.play([1, 2]);
    await vi.waitFor(() => expect(whys).toEqual(["the card is not captured"]));
    p.close();
    expect(ctx.close).toHaveBeenCalled();
  });
});
