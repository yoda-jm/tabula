import { useEffect, useMemo } from "react";
import { MarkerButton } from "./components/Marker";
import { Loaded } from "./components/Loaded";
import { LocalBand } from "./components/LocalBand";
import { Nav } from "./components/Nav";
import { SourceLink } from "./components/SourceLink";
import { ArmControl, AudioBanner, ConnectionPill, RecIndicator, StreamBanner, Toasts, UndoButtons, UpdateBanner } from "./components/shell";
import type { Role } from "./lib/api";
import { api } from "./lib/api";
import { navPages } from "./lib/nav";
import { OnDemand, warmUp } from "./lib/ondemand";
import { go, useHashRoute, usePersistent } from "./lib/route";
import { stripByPath } from "./lib/strips";
import { ChannelPage } from "./pages/ChannelPage";
import { CheckPage } from "./pages/CheckPage";
import { ConnectPage } from "./pages/ConnectPage";
import { CuePage } from "./pages/CuePage";
import { FxPage } from "./pages/FxPage";
import { MixPage } from "./pages/MixPage";
import { MetersPage } from "./pages/MetersPage";
import { MixerPage } from "./pages/MixerPage";
import { MonitorPage } from "./pages/MonitorPage";
import { RecordPage } from "./pages/RecordPage";
import { ScenesPage } from "./pages/ScenesPage";
import { UsbPage } from "./pages/UsbPage";
import { useAccess, useSchema, useStatus } from "./store/hooks";
import { store } from "./store/store";

// Loaded on demand: the pages for before the show, and those rarely opened.
// The pages of the show are not: they come with this one.
const RoutingPage = new OnDemand(() => import("./pages/RoutingPage").then((m) => m.RoutingPage));
const PatchListPage = new OnDemand(() => import("./pages/PatchListPage").then((m) => m.PatchListPage));
const AccessPage = new OnDemand(() => import("./pages/AccessPage").then((m) => m.AccessPage));
const GuidedPage = new OnDemand(() => import("./pages/GuidedPage").then((m) => m.GuidedPage));
const BrowserPage = new OnDemand(() => import("./pages/BrowserPage").then((m) => m.BrowserPage));
const RARE = [
  { page: "routing", load: RoutingPage },
  { page: "access", load: AccessPage },
  { page: "patchlist", load: PatchListPage },
  { page: "guided", load: GuidedPage },
  { page: "browser", load: BrowserPage },
] as const;

/** ConsoleApp is the GUI of the engineer and of viewers: the console's pages. */
export function ConsoleApp({ role }: { role: Role }) {
  const route = useHashRoute();
  const status = useStatus();
  const schema = useSchema();
  const who = useAccess();
  const [selected, setSelected] = usePersistent("tabula.strip", "/ch/01");
  const engineer = role === "engineer";
  const pages = useMemo(() => navPages(role), [role]);

  useEffect(() => warmUp(RARE.filter((r) => pages.includes(r.page)).map((r) => r.load)), [pages]);

  // no route yet (or a page this role does not see): the mixer when
  // connected, else the connection page, once the status is known
  useEffect(() => {
    if (engineer && !store.statusKnown) return;
    if (!route || !pages.includes(route.page)) {
      go({ page: !engineer || status.connected || status.connecting ? "mixer" : "connect" });
    }
  }, [route, pages, engineer, status.connected, status.connecting]);

  // the Channel page's route carries the strip; keep the selection in sync
  useEffect(() => {
    if (route?.page === "channel" && route.strip && stripByPath(route.strip) && route.strip !== selected) setSelected(route.strip);
  }, [route, selected, setSelected]);

  const page = route?.page ?? (engineer ? "connect" : "mixer");
  const select = (path: string) => {
    setSelected(path);
    if (page === "channel") go({ page: "channel", strip: path });
  };
  const strip = stripByPath(selected) ?? stripByPath("/ch/01")!;

  return (
    <div className={"app" + (page === "mixer" || page === "mix" ? " desk" : "")}>
      <div className="header">
        <header className="topbar">
          <a className="brand" href="#/mixer" aria-label="tabula: mixer" title={status.version ? `tabula ${status.version}` : undefined}>
            tabula
          </a>
          <ConnectionPill onClick={() => engineer && go({ page: "connect" })} />
          <span className="topbar-gap" />
          <RecIndicator onClick={() => engineer && go({ page: "record" })} />
          {engineer && <MarkerButton />}
          {engineer && <UndoButtons />}
          {engineer ? <ArmControl /> : <span className="pill readonly">read-only</span>}
          {who?.session && <SignOut />}
        </header>
        <Nav role={role} page={page} strip={strip} />
        <StreamBanner />
        <UpdateBanner />
        {engineer && <LocalBand />}
        {engineer && <AudioBanner onOpen={page !== "record" ? () => go({ page: "record" }) : undefined} />}
      </div>
      <main className="main">
        {schema === null && page !== "connect" ? (
          <p className="banner">Loading the parameter schema…</p>
        ) : page === "mixer" ? (
          <MixerPage selected={strip.path} onSelect={select} />
        ) : page === "channel" ? (
          <ChannelPage path={route?.strip ?? strip.path} onSelect={select} />
        ) : page === "meters" ? (
          <MetersPage />
        ) : page === "monitor" && engineer ? (
          <MonitorPage />
        ) : page === "routing" && engineer ? (
          <Loaded key="routing" page={RoutingPage} props={{}} />
        ) : page === "patchlist" && engineer ? (
          <Loaded key="patchlist" page={PatchListPage} props={{}} />
        ) : page === "fx" && engineer ? (
          <FxPage slot={route?.slot} />
        ) : page === "scenes" && engineer ? (
          <ScenesPage />
        ) : page === "usb" && engineer ? (
          <UsbPage />
        ) : page === "browser" ? (
          <Loaded key="browser" page={BrowserPage} props={{}} />
        ) : page === "check" && engineer ? (
          <CheckPage />
        ) : page === "guided" && engineer ? (
          <Loaded key="guided" page={GuidedPage} props={{}} />
        ) : page === "record" && engineer ? (
          <RecordPage />
        ) : page === "cue" && engineer ? (
          <CuePage />
        ) : page === "mix" && engineer ? (
          <MixPage bus={route?.bus} />
        ) : page === "access" && engineer ? (
          <Loaded key="access" page={AccessPage} props={{ tablet: route?.tablet }} />
        ) : engineer ? (
          <ConnectPage />
        ) : (
          <MixerPage selected={strip.path} onSelect={select} />
        )}
        {!engineer && (
          <p className="muted source">
            <SourceLink />
          </p>
        )}
      </main>
      <Toasts />
    </div>
  );
}

/** SignOut ends this browser's session (signed in with the engineer password). */
function SignOut() {
  const out = async () => {
    await api.logout().catch(() => undefined);
    window.location.reload();
  };
  return (
    <button type="button" className="btn" onClick={out} title="Sign out of tabula on this device">
      Sign out
    </button>
  );
}
