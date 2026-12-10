// Microphones known to the PA EQ on pink noise: their on-axis response, to
// take out of what they hear, and the band where they can be trusted.
//
// A measurement mic is an omni whose response is flat, or known from its own
// calibration file (miniDSP UMIK, Dayton EMM-6 and others come with one per
// serial number): with the file, it is trusted from 20 Hz to 16 kHz. A
// vocal mic is a fallback: directional, with a low end that depends on the
// distance (proximity effect) and a presence rise, it is trusted only from
// 150 Hz to 8 kHz, and only broad corrections are drawn from it.
//
// The vocal mics' curves are approximated from the manufacturers' published
// charts (on axis, far field, ±2 dB): a calibration file is always better.

export type MicKind = "measure" | "vocal";

export interface Mic {
  id: string;
  name: string;
  kind: MicKind;
  /** on-axis response, (Hz, dB) on a log axis, 0 dB at 1 kHz */
  curve: [number, number][];
  /** the band where its measure is trusted, Hz */
  usable: [number, number];
  /** where the curve comes from */
  source: { label: string; url: string };
  note: string;
}

/** USABLE_CALIBRATED is where a measurement mic with its calibration file is trusted. */
export const USABLE_CALIBRATED: [number, number] = [20, 16000];
const VOCAL: [number, number] = [150, 8000];
const FLAT: [number, number][] = [
  [20, 0],
  [20000, 0],
];

export const MICS: Mic[] = [
  {
    id: "ecm8000",
    name: "Behringer ECM8000",
    kind: "measure",
    curve: FLAT,
    usable: [25, 12000],
    source: { label: "Behringer ECM8000", url: "https://www.behringer.com/en/products/0506-AAA" },
    note: "Published flat from 15 Hz to 20 kHz, but units vary above 10 kHz: trusted to 12 kHz, or to 16 kHz with a calibration file.",
  },
  {
    id: "umik1",
    name: "miniDSP UMIK-1",
    kind: "measure",
    curve: FLAT,
    usable: [25, 12000],
    source: { label: "miniDSP: where is my calibration file", url: "https://support.minidsp.com/support/solutions/articles/47000681537-where-is-my-umik-1-2-calibration-file-" },
    note: "USB: plug it into the laptop, not the console. Load its calibration file (from its serial number, the 0° file) to trust it to 16 kHz.",
  },
  {
    id: "emm6",
    name: "Dayton Audio EMM-6",
    kind: "measure",
    curve: FLAT,
    usable: [25, 12000],
    source: { label: "Calibrated EMM-6 (Tape Op review)", url: "https://tapeop.com/reviews/gear/96/calibrated-dayton-emm-6-mic" },
    note: "Sold with a calibration file for its serial number: load it to trust it to 16 kHz.",
  },
  {
    id: "rtam",
    name: "dbx RTA-M",
    kind: "measure",
    curve: FLAT,
    usable: [25, 12000],
    source: { label: "dbx RTA-M", url: "https://www.sweetwater.com/store/detail/RTAM--dbx-rta-m-measurement-microphone" },
    note: "Published flat from 20 Hz to 20 kHz; no individual calibration.",
  },
  {
    id: "other-measure",
    name: "Other measurement mic (omni)",
    kind: "measure",
    curve: FLAT,
    usable: [25, 12000],
    source: { label: "Its calibration file, if it has one", url: "https://www.roomeqwizard.com/help/help_en-GB/html/calfiles.html" },
    note: "Taken as flat: load its calibration file if it has one.",
  },
  {
    id: "sm58",
    name: "Shure SM58",
    kind: "vocal",
    curve: [
      [50, -9],
      [100, -3],
      [200, -1],
      [1000, 0],
      [2000, 1],
      [3000, 3],
      [5000, 5],
      [7000, 3],
      [10000, 2],
      [15000, -6],
      [20000, -15],
    ],
    usable: VOCAL,
    source: { label: "Shure SM58 spec sheet", url: "https://www.mcgill.ca/library/files/library/sm58-user-guide.pdf" },
    note: "50 Hz-15 kHz, presence rise around 5 kHz, low end rolled off at a distance.",
  },
  {
    id: "beta58a",
    name: "Shure Beta 58A",
    kind: "vocal",
    curve: [
      [50, -8],
      [100, -2],
      [200, 0],
      [1000, 0],
      [3000, 2],
      [5000, 4],
      [7000, 2],
      [9000, 4],
      [12000, 1],
      [16000, -6],
      [20000, -15],
    ],
    usable: VOCAL,
    source: { label: "Shure Beta 58A (recordinghacks, chart)", url: "https://recordinghacks.com/microphones/shure/beta-58a" },
    note: "50 Hz-16 kHz, supercardioid: point it right at the PA.",
  },
  {
    id: "e835",
    name: "Sennheiser e835",
    kind: "vocal",
    curve: [
      [40, -10],
      [100, -3],
      [200, -1],
      [1000, 0],
      [2500, 2],
      [4000, 4],
      [6000, 3],
      [10000, 1],
      [16000, -6],
      [20000, -15],
    ],
    usable: VOCAL,
    source: {
      label: "Sennheiser e835 product specification",
      url: "https://www.sennheiser.com/globalassets/digizuite/41678-en-sp_1209_v1.0_e_835_e_835-s_product_specification_en.pdf",
    },
    note: "40 Hz-16 kHz, presence rise from 2.5 to 6 kHz.",
  },
  {
    id: "e845",
    name: "Sennheiser e845",
    kind: "vocal",
    curve: [
      [40, -10],
      [100, -3],
      [200, -1],
      [1000, 0],
      [3000, 3],
      [5000, 4],
      [8000, 2],
      [12000, 0],
      [16000, -6],
      [20000, -15],
    ],
    usable: VOCAL,
    source: {
      label: "Sennheiser e845 product specification",
      url: "https://www.sennheiser.com/globalassets/digizuite/41680-en-sp_1210_v1.0_e_845_e_845-s_product_specification_en.pdf",
    },
    note: "40 Hz-16 kHz, supercardioid: point it right at the PA.",
  },
  {
    id: "e935",
    name: "Sennheiser e935",
    kind: "vocal",
    curve: [
      [40, -9],
      [100, -2],
      [200, 0],
      [1000, 0],
      [3000, 3],
      [5000, 5],
      [8000, 3],
      [12000, 1],
      [18000, -6],
      [20000, -10],
    ],
    usable: VOCAL,
    source: { label: "Sennheiser e935 spec sheet", url: "https://www.fullcompass.com/common/files/3282-e935SpecSheet.pdf" },
    note: "40 Hz-18 kHz, presence rise around 5 kHz.",
  },
  {
    id: "e945",
    name: "Sennheiser e945",
    kind: "vocal",
    curve: [
      [40, -8],
      [100, -2],
      [200, 0],
      [1000, 0],
      [2000, 2],
      [3000, 5],
      [6000, 5],
      [8000, 3],
      [10000, 5],
      [13000, 1],
      [18000, -6],
      [20000, -10],
    ],
    usable: VOCAL,
    source: {
      label: "Sennheiser e945 product specification",
      url: "https://www.sennheiser.com/globalassets/digizuite/41698-en-sp_1219_v1.0_e_945_product_specification_en.pdf",
    },
    note: "40 Hz-18 kHz, +5 dB from 3 to 6 kHz and a peak at 10 kHz; supercardioid: point it right at the PA.",
  },
];

export const micById = (id: string) => MICS.find((m) => m.id === id) ?? MICS[0];

/** curveAt interpolates a (Hz, dB) curve on a log frequency axis, holding its ends. */
export function curveAt(c: [number, number][], f: number): number {
  if (!c.length) return 0;
  if (f <= c[0][0]) return c[0][1];
  for (let i = 1; i < c.length; i++) {
    if (f <= c[i][0]) {
      const t = Math.log(f / c[i - 1][0]) / Math.log(c[i][0] / c[i - 1][0]);
      return c[i - 1][1] + t * (c[i][1] - c[i - 1][1]);
    }
  }
  return c[c.length - 1][1];
}

/**
 * parseCalibration reads a calibration file as REW reads them: one
 * "frequency dB [phase]" line per point, separated by spaces, tabs, commas
 * or semicolons; a header (as miniDSP's "Sens Factor" line) and comments
 * are skipped. The points are sorted by frequency; null when there are
 * fewer than two.
 */
export function parseCalibration(text: string): [number, number][] | null {
  const out: [number, number][] = [];
  for (const line of text.split(/\r?\n/)) {
    const m = /^\s*([0-9.]+(?:[eE][-+]?\d+)?)[\s,;]+([-+]?[0-9.]+(?:[eE][-+]?\d+)?)/.exec(line);
    if (!m) continue;
    const f = Number(m[1]);
    const db = Number(m[2]);
    if (f > 0 && Number.isFinite(db)) out.push([f, db]);
  }
  out.sort((a, b) => a[0] - b[0]);
  return out.length >= 2 ? out : null;
}
