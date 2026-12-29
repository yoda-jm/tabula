// Live CUE (docs/recording.md, "Live CUE"): a channel of the console's card,
// or a pair (left and right), heard while it is captured, on this device
// (a browser, a phone) or on the machine running tabula. What is heard is
// the card's signal as recorded: after the headamp, before the console's
// EQ, dynamics, effects and fader.

import type { AudioStatus } from "./audio";
import { call } from "./api";

export interface CueLaptop {
  /** what plays: one channel, or left and right */
  channels?: number[];
  /** the channels reach the player now */
  playing: boolean;
  /** the output of the machine running tabula */
  device: string;
  error?: string;
}

/** CueView is GET /api/cue. */
export interface CueView {
  /** the capture listened to: a recording, the card captured without recording, or none */
  source: "recording" | "monitor" | "";
  status?: AudioStatus;
  /** listening without recording is on (waiting while a recording has the card) */
  monitor: boolean;
  monitor_error?: string;
  /** audio tracks are recorded with the sessions */
  enabled: boolean;
  /** what is wrong with the audio settings */
  error?: string;
  /** the card's channel count and rate */
  channels: number;
  rate: number;
  /** what the console's routing sends to each card channel (index 0: channel 1) */
  names?: string[];
  /** the card channels recording main L and R, 0 if none */
  main: [number, number];
  laptop: CueLaptop;
  /** browsers listening now */
  listeners: number;
}

export const cueApi = {
  get: () => call<CueView>("GET", "/api/cue"),
  monitor: (on: boolean) => call<CueView>("POST", "/api/cue/monitor", { on }),
  laptop: (channels: number[]) => call<CueView>("PUT", "/api/cue/laptop", { channels }),
};

/** streamURL is the stream of one channel, or a pair. */
export const streamURL = (channels: number[]) => "/api/cue/stream?ch=" + channels.join(",");

/** A CueChoice is something to listen to: a card channel, or a pair heard left and right. */
export interface CueChoice {
  key: string;
  channels: number[];
  label: string;
  /** what the routing sends there */
  name: string;
}

/** channelName is what the routing sends to a card channel, "" when unknown. */
export const channelName = (v: CueView, ch: number) => (v.names?.[ch - 1] ?? "").trim();

/** singles lists the card's channels. */
export function singles(v: CueView): CueChoice[] {
  return Array.from({ length: v.channels }, (_, i) => ({
    key: String(i + 1),
    channels: [i + 1],
    label: String(i + 1),
    name: channelName(v, i + 1),
  }));
}

/**
 * pairs lists the stereo pairs: main L/R first when the card records them,
 * then 1/2, 3/4… (a matrix pair sent to the card, say 23/24, is the front
 * of house as the room hears it).
 */
export function pairs(v: CueView): CueChoice[] {
  const out: CueChoice[] = [];
  const [l, r] = v.main;
  if (l > 0 && r > 0) out.push({ key: `${l},${r}`, channels: [l, r], label: `${l}/${r}`, name: "Main L/R" });
  for (let ch = 1; ch + 1 <= v.channels; ch += 2) {
    if (ch === l && ch + 1 === r) continue;
    const a = channelName(v, ch);
    const b = channelName(v, ch + 1);
    out.push({ key: `${ch},${ch + 1}`, channels: [ch, ch + 1], label: `${ch}/${ch + 1}`, name: pairName(a, b) });
  }
  return out;
}

/** pairName names a pair from its two channels: "Keys L" and "Keys R" are "Keys". */
export function pairName(a: string, b: string): string {
  if (!a && !b) return "";
  if (a === b) return a;
  const strip = (s: string) => s.replace(/[\s_-]*(L|R|left|right|G|D)$/i, "");
  if (a && strip(a) === strip(b) && strip(a) !== a) return strip(a);
  return [a || "—", b || "—"].join(" / ");
}

/** peakOf is the peak level of a card channel over the last second (linear), when its track is recorded or tested. */
export function peakOf(st: AudioStatus | undefined, ch: number): number | undefined {
  if (!st?.peaks || !st.tracks) return undefined;
  const i = st.tracks.findIndex((t) => t.channel === ch);
  return i >= 0 ? st.peaks[i] : undefined;
}

/** decode turns 16-bit little-endian PCM into one Float32Array per channel (full scale ±1). */
export function decode(bytes: Uint8Array, channels: number): Float32Array<ArrayBuffer>[] {
  const frames = Math.floor(bytes.length / (2 * channels));
  const view = new DataView(bytes.buffer, bytes.byteOffset, frames * 2 * channels);
  const out = Array.from({ length: channels }, () => new Float32Array(frames));
  for (let f = 0; f < frames; f++) {
    for (let c = 0; c < channels; c++) out[c][f] = view.getInt16((f * channels + c) * 2, true) / 32768;
  }
  return out;
}

/** CueTiming is how a stream is played: a little ahead of now, never too far behind the card. */
export interface CueTiming {
  /** how far ahead of now a block is played when the stream starts or catches up (s) */
  lead: number;
  /** a block that would play later than this ahead of now is dropped: the latency is bounded (s) */
  max: number;
}

export const CUE_TIMING: CueTiming = { lead: 0.15, max: 0.6 };

/**
 * schedule decides when a block of dur seconds plays, given when the last
 * one ends (next) and the audio clock now: just after the last one, as
 * long as that is ahead of now (else after a lead, to buffer again) and
 * not too far ahead (else it is dropped, the blocks queued play on: the
 * device's clock is slower than the card's, or the network brought a
 * burst).
 */
export function schedule(next: number, now: number, dur: number, t: CueTiming = CUE_TIMING): { at: number | null; next: number } {
  let at = next;
  if (at < now + 0.01) at = now + t.lead; // ran dry (or the start): buffer again
  if (at + dur - now > t.max) return { at: null, next }; // too far behind the card: this block is dropped
  return { at, next: at + dur };
}

/** peak is the highest absolute sample of the blocks. */
export function peak(blocks: Float32Array[]): number {
  let p = 0;
  for (const b of blocks) for (let i = 0; i < b.length; i++) p = Math.max(p, Math.abs(b[i]));
  return p;
}

/** CueState is where a player is. */
export type CueState = "idle" | "connecting" | "playing" | "waiting";

export interface PlayerEvents {
  state: (s: CueState, why?: string) => void;
  /** the peak of what was just heard (linear) */
  level?: (peak: number) => void;
}

/** BLOCK is how many frames are gathered before they are played (about 40 ms at 48 kHz). */
const BLOCK = 2048;

/** FADE is how long a change of channel crossfades (s): no click, no gap. */
export const FADE = 0.04;

/** A Voice is one stream as heard: its own gain, to fade it in and out. */
interface Voice {
  gain: GainNode;
  /** when its last block ends (audio clock) */
  next: number;
  /** a block of it is scheduled: it is heard, or fading in */
  live: boolean;
}

/**
 * CuePlayer plays a CUE stream in this browser. It is created by a tap
 * (browsers, iOS above all, start audio on a user gesture only), asks
 * again when the stream ends (a recording taking the card, the network)
 * and stops when told. A change of channel crossfades: what played goes
 * on until the new channel's first block, then fades out as it fades in.
 */
export class CuePlayer {
  private ctx: AudioContext;
  private gain: GainNode;
  private abort: AbortController | null = null;
  private stopped = false;
  private channels: number[] = [];
  /** the stream heard (or fading in) */
  private voice: Voice | null = null;

  constructor(
    private ev: PlayerEvents,
    ctx?: AudioContext,
  ) {
    this.ctx = ctx ?? new AudioContext({ latencyHint: "interactive" });
    this.gain = this.ctx.createGain();
    this.gain.connect(this.ctx.destination);
    // a silent buffer played now unlocks the audio on iOS, in the gesture
    const unlock = this.ctx.createBufferSource();
    unlock.buffer = this.ctx.createBuffer(1, 1, this.ctx.sampleRate);
    unlock.connect(this.ctx.destination);
    unlock.start();
    void this.ctx.resume();
  }

  setVolume(v: number) {
    this.gain.gain.value = v;
  }

  /** play listens to channels (one, or left and right), in place of what played: they crossfade. */
  play(channels: number[]) {
    this.channels = channels;
    this.stopped = false;
    void this.ctx.resume();
    this.abort?.abort();
    const ctl = new AbortController();
    this.abort = ctl;
    void this.loop(ctl);
  }

  /** stop stops listening, fading out; the player may play again. */
  stop() {
    this.stopped = true;
    this.abort?.abort();
    this.abort = null;
    if (this.voice) this.retire(this.voice, this.ctx.currentTime);
    this.voice = null;
    this.ev.state("idle");
  }

  /** close stops and lets the audio go. */
  close() {
    this.stop();
    setTimeout(() => void this.ctx.close(), FADE * 1000 + 50);
  }

  /** retire fades a voice out from at, then lets it go (its blocks still queued play silent). */
  private retire(v: Voice, at: number) {
    const p = v.gain.gain;
    p.cancelScheduledValues(at);
    p.setValueAtTime(1, at);
    p.linearRampToValueAtTime(0, at + FADE);
    const until = Math.max(v.next, at + FADE) - this.ctx.currentTime;
    setTimeout(() => v.gain.disconnect(), until * 1000 + 100);
  }

  private async loop(ctl: AbortController) {
    let wait = 500;
    while (!ctl.signal.aborted && !this.stopped) {
      this.ev.state("connecting");
      let why = "";
      try {
        const res = await fetch(streamURL(this.channels), { signal: ctl.signal, cache: "no-store" });
        if (!res.ok || !res.body) {
          try {
            why = ((await res.json()) as { error?: string }).error ?? res.statusText;
          } catch {
            why = `${res.status} ${res.statusText}`;
          }
        } else {
          wait = 500;
          await this.read(
            res.body.getReader(),
            Number(res.headers.get("X-Cue-Channels") ?? 1),
            Number(res.headers.get("X-Cue-Rate") ?? 48000),
            ctl,
          );
          why = "the stream ended";
        }
      } catch (e) {
        if (ctl.signal.aborted) return;
        why = e instanceof Error ? e.message : String(e);
      }
      if (ctl.signal.aborted) return;
      this.ev.state("waiting", why);
      this.ev.level?.(0);
      await new Promise((r) => setTimeout(r, wait));
      wait = Math.min(wait * 2, 4000);
    }
  }

  private async read(reader: ReadableStreamDefaultReader<Uint8Array>, channels: number, rate: number, ctl: AbortController) {
    const frameBytes = 2 * channels;
    let pending = new Uint8Array(0);
    const g = this.ctx.createGain();
    g.gain.value = 0;
    g.connect(this.gain);
    const v: Voice = { gain: g, next: 0, live: false };
    let first = true;
    const onAbort = () => void reader.cancel().catch(() => undefined);
    ctl.signal.addEventListener("abort", onAbort);
    try {
      for (;;) {
        const { value, done } = await reader.read();
        if (done || ctl.signal.aborted) return;
        if (first) {
          first = false;
          this.ev.state("playing");
        }
        const joined = new Uint8Array(pending.length + value.length);
        joined.set(pending);
        joined.set(value, pending.length);
        const whole = Math.floor(joined.length / frameBytes);
        if (whole < BLOCK) {
          pending = joined;
          continue;
        }
        pending = joined.slice(whole * frameBytes);
        this.playBlock(v, decode(joined.subarray(0, whole * frameBytes), channels), rate);
      }
    } finally {
      ctl.signal.removeEventListener("abort", onAbort);
      if (!v.live) g.disconnect(); // never heard
    }
  }

  private playBlock(v: Voice, data: Float32Array<ArrayBuffer>[], rate: number) {
    const frames = data[0].length;
    const dur = frames / rate;
    const { at, next } = schedule(v.next, this.ctx.currentTime, dur);
    v.next = next;
    this.ev.level?.(peak(data));
    if (at === null) return;
    if (!v.live) {
      // heard from at: it fades in as what played fades out
      v.live = true;
      v.gain.gain.setValueAtTime(0, at);
      v.gain.gain.linearRampToValueAtTime(1, at + FADE);
      if (this.voice && this.voice !== v) this.retire(this.voice, at);
      this.voice = v;
    }
    const buf = this.ctx.createBuffer(2, frames, rate);
    buf.copyToChannel(data[0], 0);
    buf.copyToChannel(data[1] ?? data[0], 1);
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.connect(v.gain);
    src.start(at);
  }
}
