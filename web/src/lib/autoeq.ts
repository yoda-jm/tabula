// The PA's EQ drawn from pink noise: the main L/R plays pink noise, a mic in
// the room hears it, the RTA averages what it hears over a few seconds (and
// a few places). Pink noise is flat on the RTA's constant-percentage bands,
// so what is not flat, once the mic's own response is taken out, is the PA
// and the room. Inside the band the mic is trusted in, broad parametric
// bands are fitted against the gap to the target, cutting rather than
// boosting, and never boosting to fill the PA's roll-off at either end. A starting point, for the ears to finish.

import type { Band } from "./eq";
import { bandDb } from "./eq";

/** RtaAverage averages RTA frames (dB per band) as powers. */
export class RtaAverage {
  private sum: number[] = [];
  count = 0;
  push(values: number[]) {
    values.forEach((v, i) => {
      this.sum[i] = (this.sum[i] ?? 0) + (Number.isFinite(v) ? Math.pow(10, v / 10) : 0);
    });
    this.count++;
  }
  mean(): number[] {
    return this.sum.map((s) => (s > 0 ? 10 * Math.log10(s / this.count) : -Infinity));
  }
  clear() {
    this.sum = [];
    this.count = 0;
  }
}

/** smooth averages each band with its neighbours, as powers: about a third of an octave on tenth-of-an-octave bands. */
export function smooth(values: number[]): number[] {
  const w = [0.5, 1, 1, 1, 0.5];
  return values.map((_, i) => {
    let s = 0;
    let n = 0;
    w.forEach((k, j) => {
      const v = values[i + j - 2];
      if (v !== undefined && Number.isFinite(v)) {
        s += k * Math.pow(10, v / 10);
        n += k;
      }
    });
    return n ? 10 * Math.log10(s / n) : -Infinity;
  });
}

/** Targets: flat, or a gentle tilt falling 1 dB per octave above 1 kHz. */
export const TARGETS = {
  flat: { label: "Flat", at: (_f: number) => 0 },
  tilt: { label: "Gentle tilt (−1 dB/octave above 1 kHz)", at: (f: number) => (f > 1000 ? -Math.log2(f / 1000) : 0) },
};
export type TargetId = keyof typeof TARGETS;

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? (s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : 0;
};

/**
 * deviation is how far each band stands from the target, in dB, once the
 * mic's response is taken out and the curve smoothed, relative to its
 * median in the usable band: NaN outside that band.
 */
export function deviation(measured: number[], freq: (i: number) => number, mic: (f: number) => number, usable: [number, number], target: (f: number) => number): number[] {
  const flat = smooth(measured.map((v, i) => v - mic(freq(i))));
  const inside = (i: number) => freq(i) >= usable[0] && freq(i) <= usable[1] && Number.isFinite(flat[i]);
  const rel = flat.map((v, i) => v - target(freq(i)));
  const ref = median(rel.filter((_, i) => inside(i)));
  return rel.map((v, i) => (inside(i) ? v - ref : NaN));
}

/**
 * Limits of the fit: cuts to −9 dB, boosts to +3 dB and only between 100 Hz
 * and 8 kHz (a PA's natural roll-off at either end, and the highs lost over
 * distance in the air, are not to be filled), Q from 0.7 to 4 (2 octaves to
 * a third).
 */
export const FIT = { maxCut: -9, maxBoost: 3, boostFrom: 100, boostTo: 8000, qMin: 0.7, qMax: 4, stopAt: 2, share: 0.8 };

/** qFor is the Q of a bell spanning that many octaves between its half-gain points. */
export const qFor = (octaves: number) => Math.SQRT2 ** octaves / (Math.pow(2, octaves) - 1);

/**
 * fitEq places up to n parametric bands against a deviation: each at the
 * largest gap left, as wide as the gap, 80% of its depth (a boost no more
 * than +3 dB, a cut to −9), until no gap of more than 2 dB is left. It
 * returns the bands and the deviation left with them.
 */
export function fitEq(dev: number[], freq: (i: number) => number, n: number, maxQ = FIT.qMax): { bands: Band[]; left: number[] } {
  const left = [...dev];
  const bands: Band[] = [];
  for (let k = 0; k < n; k++) {
    let at = -1;
    left.forEach((v, i) => {
      const boost = v < 0;
      if (boost && (freq(i) < FIT.boostFrom || freq(i) > FIT.boostTo)) return;
      if (Number.isFinite(v) && (at < 0 || Math.abs(v) > Math.abs(left[at]))) at = i;
    });
    if (at < 0 || Math.abs(left[at]) < FIT.stopAt) break;
    const peak = left[at];
    // the gap's width, where it is still half as deep, on the same side
    let lo = at;
    let hi = at;
    while (lo > 0 && Number.isFinite(left[lo - 1]) && Math.sign(left[lo - 1]) === Math.sign(peak) && Math.abs(left[lo - 1]) >= Math.abs(peak) / 2) lo--;
    while (hi < left.length - 1 && Number.isFinite(left[hi + 1]) && Math.sign(left[hi + 1]) === Math.sign(peak) && Math.abs(left[hi + 1]) >= Math.abs(peak) / 2) hi++;
    const octaves = Math.max(0.25, Math.log2(freq(hi) / freq(lo)) + 0.1);
    const q = Math.min(maxQ, Math.max(FIT.qMin, qFor(octaves)));
    // the limits hold for all the bands together, not for each
    const already = bands.reduce((sum, b) => sum + bandDb(b, freq(at)), 0);
    const gain = Math.round(Math.max(FIT.maxCut - already, Math.min(FIT.maxBoost - already, -peak * FIT.share)) * 2) / 2;
    if (Math.abs(gain) < 1) break;
    const band: Band = { type: "PEQ", freq: Math.round(freq(at)), gain, q: Math.round(q * 10) / 10 };
    bands.push(band);
    left.forEach((v, i) => {
      if (Number.isFinite(v)) left[i] = v + bandDb(band, freq(i));
    });
  }
  return { bands, left };
}
