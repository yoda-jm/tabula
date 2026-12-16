// The guided soundcheck's presets, read from data/soundcheck-presets.md: a
// Markdown page of tables an engineer can read and edit, kept apart from the
// code. This module reads its tables and gives them typed; lib/guided.ts and
// lib/stage.ts use them.

import text from "../data/soundcheck-presets.md?raw";

/** A table's rows, each a map from the header's cell to the row's cell. */
export type Rows = Record<string, string>[];

/**
 * tables reads the Markdown pipe tables of a page, each under the title of
 * the heading above it ("Mics and DIs", "Moves").
 */
export function tables(md: string): Map<string, Rows> {
  const out = new Map<string, Rows>();
  let heading = "";
  let header: string[] | null = null;
  const cells = (line: string) =>
    line
      .trim()
      .replace(/^\||\|$/g, "")
      .split("|")
      .map((c) => c.trim());
  for (const line of md.split("\n")) {
    const h = /^#+\s+(.*)$/.exec(line);
    if (h) {
      heading = h[1].trim();
      header = null;
      continue;
    }
    if (!line.trim().startsWith("|")) {
      header = null;
      continue;
    }
    const row = cells(line);
    if (!header) {
      header = row;
      out.set(heading, []);
      continue;
    }
    if (row.every((c) => /^:?-+:?$/.test(c))) continue;
    const rec: Record<string, string> = {};
    header.forEach((k, i) => (rec[k] = row[i] ?? ""));
    out.get(heading)!.push(rec);
  }
  return out;
}

const T = tables(text);

/** table gives the rows under a heading, or throws: a renamed heading is a bug to see at once. */
export function table(heading: string, from = T): Rows {
  const rows = from.get(heading);
  if (!rows) throw new Error(`soundcheck presets: no table under "${heading}"`);
  return rows;
}

/** list reads a comma-separated cell; "-" or empty is none. */
export const list = (cell: string | undefined) =>
  (cell ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter((s) => s && s !== "-");

/** num reads a number cell ("+2", "-20", "1.4"); empty or "-" is 0. */
export const num = (cell: string | undefined) => {
  const t = (cell ?? "").trim().replace("−", "-");
  return !t || t === "-" ? 0 : Number(t);
};

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * A name matcher: "contains" words anywhere ("a+b": both, b after a),
 * "words" only as a word of their own, numbers may follow.
 */
export function matcher(contains: string[], words: string[]): (name: string) => boolean {
  const res = words.map((w) => new RegExp(`(^|[^\\p{L}\\p{N}])${esc(w.toLowerCase())}(?!\\p{L})`, "u"));
  const parts = contains.map((c) => c.toLowerCase().split("+"));
  return (name) => {
    const n = name.toLowerCase();
    if (res.some((re) => re.test(n))) return true;
    return parts.some((ps) => {
      let at = 0;
      for (const p of ps) {
        const i = n.indexOf(p, at);
        if (i < 0) return false;
        at = i + p.length;
      }
      return true;
    });
  };
}

/** guesser builds "the first row whose name matches" from a table with Contains and Words columns. */
export function guesser(rows: Rows, key: string): (name: string) => string | undefined {
  const ms = rows.map((r) => ({ id: r[key], match: matcher(list(r.Contains), list(r.Words)) }));
  return (name) => ms.find((m) => m.match(name))?.id;
}
