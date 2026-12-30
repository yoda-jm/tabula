// The licence texts that come with the GUI's libraries must be in
// THIRD-PARTY-NOTICES.txt, which the release archives hold.

import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const web = join(__dirname, "../..");
const squash = (s: string) => s.replace(/\s+/g, " ").trim();
const notices = squash(readFileSync(join(web, "../THIRD-PARTY-NOTICES.txt"), "utf8"));
const lock = JSON.parse(readFileSync(join(web, "package-lock.json"), "utf8")) as { packages: Record<string, { dev?: boolean; optional?: boolean; devOptional?: boolean }> };
const shipped = Object.entries(lock.packages)
  .filter(([path, p]) => path && !p.dev && !p.optional && !p.devOptional)
  .map(([path]) => path);

describe("third-party notices", () => {
  it.each(shipped)("%s", (path) => {
    expect(notices).toContain(path.replace(/^.*node_modules\//, ""));
    const file = join(web, path, "LICENSE");
    if (!existsSync(file)) return; // qrcode-generator: its licence is a line in its source
    for (const part of readFileSync(file, "utf8").split(/\n\s*\n/).slice(1)) expect(notices).toContain(squash(part));
  });
});
