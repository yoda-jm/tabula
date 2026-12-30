import { Loaded } from "./components/Loaded";
import { OnDemand } from "./lib/ondemand";
import { MusicianApp } from "./pages/MixPage";
import { NoAccess } from "./pages/NoAccess";
import { useAccess } from "./store/hooks";

// A musician's phone gets their mix only, not the console's pages.
const ConsoleApp = new OnDemand(() => import("./ConsoleApp").then((m) => m.ConsoleApp));

export function App() {
  const who = useAccess();
  if (!who) return <p className="banner">Reaching tabula…</p>;
  if (who.role === "none") return <NoAccess />;
  if (who.role === "musician") return <MusicianApp />;
  return <Loaded page={ConsoleApp} props={{ role: who.role }} />;
}
