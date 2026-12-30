// Every page rendered from what tabula serves for the demo show on an
// emulated M32C (written by `go run ./web/fixture`, so Go is needed): a page
// that throws, prints NaN or undefined, or makes React warn (a list without
// keys…) fails here. Server rendering: effects do not run, so this covers
// what a page shows from the store, not its clicks.

import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { ReactElement } from "react";
import { renderToString } from "react-dom/server";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Status, Whoami } from "../lib/api";
import { NEW_SETTINGS } from "../lib/patchlist";
import { MarkerButton } from "../components/Marker";
import { UndoButtons, UpdateBanner } from "../components/shell";
import { ALL_STRIPS } from "../lib/strips";
import { store } from "../store/store";
import { AccessPage, Code, CodeDone, Devices, DisconnectDialog, OldLink, TABLET, tabletGrant } from "./AccessPage";
import { BrowserPage } from "./BrowserPage";
import { ChannelPage } from "./ChannelPage";
import { CheckLines, CheckPage } from "./CheckPage";
import { ConnectPage } from "./ConnectPage";
import { FxPage } from "./FxPage";
import { GUIDED_KEY, GuidedPage } from "./GuidedPage";
import type { GuidedState } from "./GuidedPage";
import { InitConsole } from "./InitConsole";
import { MixerPage } from "./MixerPage";
import { MetersPage } from "./MetersPage";
import { MixPage, MusicianApp } from "./MixPage";
import { MonitorPage } from "./MonitorPage";
import { NoAccess, SignInHere } from "./NoAccess";
import { PatchListEditor } from "./PatchListPage";
import { PlayRoutingNote, RecordPage } from "./RecordPage";
import { RoutingPage } from "./RoutingPage";
import { SceneSafes, SnippetFilters } from "./Safes";
import { Changes, SceneFiles } from "./SceneFiles";
import { SetlistCard } from "./Setlist";
import { TakeHome } from "./TakeHome";
import { ScenesPage } from "./ScenesPage";
import { UsbPage } from "./UsbPage";

const root = fileURLToPath(new URL("../../..", import.meta.url));
const engineer: Whoami = { role: "engineer", local: true, link: false, musicians_can_write: true };
const viewer: Whoami = { role: "viewer", local: false, link: true, musicians_can_write: true };
const musician: Whoami = { role: "musician", name: "Margot", bus: 3, buses: [3, 4], local: false, link: true, musicians_can_write: true };

let dir = "";
let status: Status;
let errors: string[] = [];

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), "tabula-pages-"));
  execFileSync("go", ["run", "./web/fixture", dir], { cwd: root, stdio: "inherit" });
  const json = (name: string) => JSON.parse(readFileSync(join(dir, name + ".json"), "utf8"));
  status = json("status");
  const answers: Record<string, unknown> = {
    "/api/whoami": engineer,
    "/api/schema": json("schema"),
    "/api/state": json("state"),
    "/api/status": status,
    "/api/record": json("record"),
    "/api/check": json("check"),
  };
  vi.stubGlobal("fetch", async (url: string) => {
    const body = answers[url.split("?")[0]];
    return new Response(JSON.stringify(body ?? { error: "not in the fixture" }), {
      status: body === undefined ? 404 : 200,
      headers: { "Content-Type": "application/json" },
    });
  });
  await store.loadAccess();
  await store.loadSchema();
  store.setStatus(status);
  store.setRecord(json("record"));
  await store.reloadState();
}, 120_000);

afterAll(() => {
  vi.unstubAllGlobals();
  if (dir) rmSync(dir, { recursive: true, force: true });
});

// React's warnings (keys, invalid DOM nesting…) fail the test that caused them
beforeEach(() => {
  errors = [];
  vi.spyOn(console, "error").mockImplementation((...args: unknown[]) => void errors.push(args.map(String).join(" ")));
  store.setAccess(engineer);
});
afterEach(() => {
  vi.restoreAllMocks();
  expect(errors).toEqual([]);
});

/** render renders a page and checks it shows no broken value. */
function render(page: ReactElement): string {
  const html = renderToString(page);
  expect(html).not.toMatch(/\bNaN\b|\bundefined\b|\[object Object\]|Infinity/); // in the text or an attribute (cx="NaN")
  return html;
}

const noop = () => {};

describe("pages", () => {
  it("loaded the demo show", () => {
    expect(store.status.connected).toBe(true);
    expect(store.getValue("/ch/12/config/name")?.value).toBe("Vx Theo");
  });

  it("mixer", () => {
    const html = render(<MixerPage selected="/ch/01" onSelect={noop} />);
    expect(html).toContain("Mute groups");
    expect(html).toContain("No solo");
  });

  it("every strip on the Channel page", () => {
    for (const s of ALL_STRIPS) {
      const html = render(<ChannelPage path={s.path} onSelect={noop} />);
      expect(html, s.path).toContain(s.label);
    }
    expect(render(<ChannelPage path="/ch/14" onSelect={noop} />)).toContain("eq-handle");
  }, 60_000);

  it("meter bridge, gain reductions and DCA meters", () => {
    // meters as the console sends them: levels, gate and compressor gains (1 = none), DCA levels
    store.setMeters("0", Array.from({ length: 70 }, (_, i) => (i === 11 ? 1.2 : 0.1)));
    store.setMeters("1", [...Array(32).fill(0.1), ...Array(32).fill(1), ...Array(32).fill(0.5)]);
    store.setMeters("5:0:0", Array(27).fill(0.2));
    try {
      const html = render(<MetersPage />);
      for (const title of ["Inputs", "Aux ins", "FX returns", "Mix buses", "Matrices", "Main", "DCAs"]) expect(html).toContain(title);
      expect(html).toContain("Vx Theo");
      expect(html).toContain("Gain reduction 6.0 dB"); // the channels' compressors at a gain of 0.5
      expect(html).toContain("Ch 12 clipped"); // above 0 dBFS: its clip light is lit
      const channel = render(<ChannelPage path="/ch/12" onSelect={noop} />);
      expect(channel).toContain("dyn-meter");
      expect(channel).toContain("6.0 dB");
      expect(render(<MixerPage selected="/ch/01" onSelect={noop} />)).toContain("meter gr");
    } finally {
      for (const id of ["0", "1", "5:0:0"]) store.setMeters(id, []);
    }
  });

  it("monitor", () => {
    const html = render(<MonitorPage />);
    expect(html).toContain("Talkback");
    expect(html).toContain("Oscillator");
  });

  it("routing", () => {
    expect(render(<RoutingPage />)).toContain("Patchbay");
  });

  it("the patch list", () => {
    const html = render(<PatchListEditor initial={NEW_SETTINGS} />);
    for (const t of ["Download the PDF", "Vx Theo", "AES50 A 12", "MixBus 01", "Generated by Tabula"]) expect(html).toContain(t);
    expect(html).toContain(`aria-label="Print ch 12"`);
    expect(html).not.toContain(`aria-label="Print ch 17"`); // the same input as ch 12: left out
  });

  it("every FX slot", () => {
    render(<FxPage />);
    for (let slot = 1; slot <= 8; slot++) render(<FxPage slot={slot} />);
  });

  it("scenes, scene files, USB stick", () => {
    expect(render(<ScenesPage />)).toContain("What every scene recall keeps");
    expect(render(<SceneSafes slot={1} />)).toContain("Routing");
    expect(render(<SnippetFilters slot={0} />)).toContain("Vx Theo"); // strips show their names
    render(<SceneFiles />);
    const same = { file: "demo.scn", lines: 2117, changes: [] };
    expect(render(<Changes changes={same} />)).toContain("Nothing changes");
    const some = {
      ...same,
      changes: [
        { addr: "/ch/12/mix/on", before: "ON", after: "OFF" },
        { addr: "/headamp/000/phantom", before: "OFF", after: "ON" },
      ],
      skipped: ["/no/such/node 1"],
    };
    const told = render(<Changes changes={some} />).replace(/<!-- -->/g, "");
    for (const what of ["2 settings will change", "+48 V turned on", "Ch 12 Vx Theo", "1 line will be skipped"]) expect(told).toContain(what);
    const init = render(<InitConsole />);
    for (const what of ["Initialize the console…", "Erase the show…", "Erase the presets…"]) expect(init).toContain(what);
    render(<UsbPage />);
  });

  it("browser", () => {
    expect(render(<BrowserPage />)).toContain("/ch");
  });

  it("the pre-show check", () => {
    const check = JSON.parse(readFileSync(join(dir, "check.json"), "utf8"));
    expect(render(<CheckPage />)).toContain("Pre-show check");
    const html = render(<CheckLines view={check} />);
    for (const id of ["Console", "Card mode", "Sample rate", "Disk", "Power", "Sleep", "Phones"]) expect(html).toContain(id);
    expect(html).toContain("tabula-emu · M32C · fw 4.06: connected and synced");
  });

  it("the guided soundcheck, every stage and every screen", () => {
    const base: GuidedState = {
      phase: "setup",
      channels: { "/ch/12": "vocal", "/ch/03": "snare" },
      steps: ["linecheck", "foh", "ringfoh", "ringout", "ringall", "gain", "lowcut", "eq", "dynamics", "monitors", "band", "save"],
      preset: "learn",
      byStep: false,
      index: 0,
      outcomes: { "linecheck:/ch/03": "done", "gain:/ch/12": "redo" },
      notes: { "gain:/ch/12": "louder at the show" },
      wedge: 1,
    };
    let kept = "";
    const g = globalThis as { window?: unknown };
    const had = g.window;
    g.window = { localStorage: { getItem: (k: string) => (k === GUIDED_KEY ? kept : null), setItem: noop } };
    const show = (st: Partial<GuidedState>) => {
      kept = JSON.stringify({ ...base, ...st });
      return render(<GuidedPage />);
    };
    try {
      const setup = show({});
      expect(setup).toContain("Before the soundcheck");
      expect(setup).toContain("Vx Theo");
      expect(show({ phase: "steps" })).toContain("Quick baseline");
      const titles = ["Line check", "Line check", "Front of house", "Ring out the PA", "Ring out the monitors", "All mics open", "Gain with the musician", "Low cut", "EQ", "Dynamics", "Gain with the musician", "Low cut", "EQ", "Dynamics", "Musicians&#x27; monitors", "Whole band", "Save"];
      titles.forEach((t, index) => expect(show({ phase: "run", index }), String(index)).toContain(t));
      const gain = show({ phase: "run", index: 6 });
      expect(gain).toContain("Target peak");
      expect(gain).toContain("guided-list");
      const pa = show({ phase: "run", index: 3 });
      expect(pa).toContain("show level");
      expect(pa).toContain("Mute the mic");
      expect(pa).toContain("on this mic&#x27;s own EQ");
      const ring = show({ phase: "run", index: 4 });
      expect(ring).toContain("closer to the wedge");
      expect(ring).toContain("Mute the wedge");
      expect(ring).toContain("Theo IEM");
      const summary = show({ phase: "summary" });
      expect(summary).toContain("to redo");
      expect(summary).toContain("Download the report");
      const withMics = { mics: { "/ch/12": "beta58a", "/ch/03": "beta56a" } };
      expect(show(withMics)).toContain("Mic of");
      const prep = show({ ...withMics, phase: "run", steps: ["prep", "linecheck"], index: 0 });
      expect(prep).toContain("Starting points");
      expect(prep).toContain("Shure Beta 58A");
      expect(prep).toContain("the Shure Beta 56A does it");
      expect(prep).toContain("Apply the starting points");
      const eq = show({ ...withMics, phase: "run", steps: ["eq"], index: 0 });
      expect(eq).toContain("Starting point:");
    } finally {
      g.window = had;
    }
  });

  it("record, connect, access", () => {
    const record = render(<RecordPage />);
    expect(record).toContain("Start recording");
    expect(record).toContain("USB stick");
    expect(render(<ConnectPage />)).toContain("tabula-emu");
    render(<AccessPage />);
    render(<AccessPage tablet />);
  });

  it("the devices of a person", () => {
    const at = "2026-12-15T20:00:00Z";
    const device = (id: string, name: string) => ({ id, name, created: at, seen: at });
    const grant = {
      id: "g", name: "Theo", role: "musician" as const, bus: 3, created: at,
      devices: [device("a", "Safari on iPhone"), device("b", "Chrome on Android")],
    };
    const online = { grants: {}, devices: { a: { streams: 1, addr: "192.0.2.10", seen: at } }, guests: [] };
    const all = render(<Devices grant={grant} online={online} onEnd={noop} />);
    expect(all).toContain("192.0.2.10");
    expect(all).toContain("Last seen");
    expect(all).toContain("Disconnect all of Theo&#x27;s devices");
    const mine = render(<Devices grant={grant} current="a" online={online} onEnd={noop} />);
    expect(mine).toContain("This device");
    expect(mine).not.toContain("Disconnect Safari on iPhone");
    expect(render(<Devices grant={{ ...grant, devices: undefined }} onEnd={noop} />)).toContain("No device connected");
    const ask = render(<DisconnectDialog ending={{ grant, device: grant.devices[1] }} onConfirm={noop} onCancel={noop} />);
    expect(ask).toContain("Disconnect Chrome on Android (Theo)?");
    expect(ask).toContain("a new QR code");
    const code = render(<Code invite={{ token: "secret", digits: "12345678", expires: at, left: 890 }} base="http://192.0.2.1:8033" onExpired={noop} />);
    expect(code).toMatch(/15.*min left/);
    expect(render(<CodeDone grant={grant} before={["a"]} />)).toContain("<strong>Chrome on Android</strong> connected at");
    expect(render(<CodeDone grant={grant} before={["a", "b"]} />)).toContain("does not work any more");
    expect(render(<OldLink grant={{ ...grant, token_until: at, seen: at }} onEnd={noop} />)).toContain("Last used without being listed");
    expect(code).toContain("http://192.0.2.1:8033/a/secret");
    expect(code.replace(/<!-- -->/g, "")).toMatch(/192\.0\.2\.1:8033\/c<.*1234 5678</);
    expect(code).toContain("one device");
    expect(code).not.toContain("certificate");
    const secure = render(<Code invite={{ token: "secret", digits: "12345678", expires: at, left: 890 }} base="https://192.0.2.1:8443" onExpired={noop} />);
    expect(secure).toContain("tabula makes its own certificate"); // and what to tap
  });

  it("finds the engineer of the tablet card", () => {
    const g = (id: string, name: string, role: "engineer" | "viewer", session = false) =>
      ({ id, name, role, session, created: "2026-12-15T20:00:00Z" });
    expect(tabletGrant([])).toBeUndefined();
    expect(tabletGrant([g("1", "Theo", "engineer"), g("2", TABLET, "viewer"), g("3", TABLET, "engineer", true)])).toBeUndefined();
    expect(tabletGrant([g("1", TABLET, "engineer"), g("2", "Theo", "engineer"), g("3", TABLET, "engineer")])?.id).toBe("3");
  });

  it("Undo and Redo, side by side even with nothing to redo", () => {
    try {
      expect(render(<UndoButtons />)).toBe(""); // not told yet
      store.setUndo({ count: 1, what: "/ch/12/mix/fader (was -10.0)", redo_count: 0 });
      let html = render(<UndoButtons />);
      expect(html).toContain("Undo /ch/12/mix/fader (was -10.0)");
      expect(html).toContain("Nothing to redo");
      store.setUndo({ count: 0, redo_count: 2, redo: "/ch/12/mix/fader (to -3.0)" });
      html = render(<UndoButtons />);
      expect(html).toContain("Nothing to undo");
      expect(html).toContain("Redo /ch/12/mix/fader (to -3.0)");
      expect(html).toContain("Redo<!-- --> (2)");
    } finally {
      store.setUndo(null);
    }
  });

  it("the setlist, and the marker button while recording", () => {
    const rec = store.record;
    store.setSetlist({ songs: ["Opening", "Second song", "Encore"], next: 1 });
    try {
      const page = render(<SetlistCard />);
      expect(page).toContain("3 songs");
      expect(page).toContain("2. Second song");
      expect(render(<MarkerButton />)).toBe(""); // not recording
      store.setRecord({ ...rec!, recording: true, name: "2026-10-27_203000" });
      const button = render(<MarkerButton />);
      expect(button).toContain("Second song");
      expect(button).toContain("Mark 2. Second song");
      store.setSetlist({ songs: [], next: 0 });
      expect(render(<MarkerButton />)).toContain("Add a marker");
    } finally {
      store.setRecord(rec);
      store.setSetlist(null);
    }
  });

  it("taking a session home", () => {
    const detail = {
      name: "2026-10-25_203512",
      meta: { start: "2026-10-25T20:35:12Z", events: 120, markers: 3, duration: 5400,
        audio: { rate: 48000, bits: 24, channels: 32, offset: 0.1, frames: 2.6e8, tracks: [{ channel: 1, name: "Kick", file: "audio/01 Kick.wav" }] } },
      size: 12.3e9,
      flac_size: 8.6e9,
    };
    const html = render(<TakeHome detail={detail} recording={false} recordingThis={false} />);
    expect(html).toContain("Download as a zip");
    expect(html.replace(/<!-- -->/g, "")).toContain("FLAC · about 8.6 GB");
    expect(render(<TakeHome detail={detail} recording={true} recordingThis={true} />)).toContain("still being recorded");
  });

  it("says whether a virtual soundcheck is heard", () => {
    // the demo show: inputs on the stage, the PLAY routing on the card as from the factory
    expect(render(<PlayRoutingNote toCard={true} />).replace(/<!-- -->/g, "")).toContain("takes the card on inputs 1-8 ← CARD1-8");
    expect(render(<PlayRoutingNote toCard={false} />)).toContain("they will not hear the tracks");
  });

  it("every in-ear mix", () => {
    for (let bus = 1; bus <= 16; bus++) render(<MixPage bus={bus} />);
  }, 60_000);

  it("a stereo in-ear mix has pans", () => {
    const link = (on: number) => store.applyChanges([{ addr: "/config/buslink/7-8", text: on ? "ON" : "OFF", value: on, origin: "console" }]);
    link(1);
    try {
      const html = render(<MixPage bus={7} />);
      expect(html).toContain("Buses 7-8, stereo");
      expect(html).toContain("iem-pan-track");
    } finally {
      link(0);
    }
  });

  it("a musician's phone", () => {
    store.setAccess(musician);
    render(<MusicianApp />);
  });

  it("a viewer sees the pages read-only", () => {
    store.setAccess(viewer);
    const html = render(<MixerPage selected="/ch/01" onSelect={noop} />);
    expect(html).toContain("disabled");
    render(<ChannelPage path="/ch/14" onSelect={noop} />);
    render(<MonitorPage />);
  });

  it("a device without access", () => {
    store.setAccess({ role: "none", local: false, link: false, musicians_can_write: false });
    render(<NoAccess />);
  });

  it("the sign-in page leads to HTTPS before it asks for the password over the Wi-Fi", () => {
    const who = { role: "none", local: false, link: false, password: true, https_port: 8443, musicians_can_write: false } as const;
    const page = (w: object, url: string) => render(<SignInHere who={{ ...who, ...w }} url={url} />);
    const plain = page({}, "http://192.0.2.1:8033/#/mixer");
    expect(plain).toContain('href="https://192.0.2.1:8443#/mixer"');
    expect(plain).not.toContain('type="password"');
    expect(page({}, "https://192.0.2.1:8443/")).toContain('type="password"');
    expect(page({ local: true }, "http://localhost:8033/")).toContain('type="password"');
    expect(page({ https_port: undefined }, "http://192.0.2.1:8033/")).toContain('type="password"');
  });

  it("asks to reload a page opened before tabula was updated", () => {
    expect(render(<UpdateBanner />)).toBe("");
    store.setStatus({ ...status, version: "v9.9.9" });
    expect(render(<UpdateBanner />)).toContain("reload the page");
    store.setStatus(status);
  });
});
