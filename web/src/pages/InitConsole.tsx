// Initialize: the console's three ways of starting over, as on its own
// Setup → Initialize screen. Each asks first (lib/risky.ts says what goes)
// and needs armed writes; they sit on their own tab of the Scenes page,
// away from the recalls of a show.

import { useState } from "react";
import { ConfirmDialog } from "../components/shell";
import { ApiError } from "../lib/api";
import type { InitWhat } from "../lib/library";
import { libraryApi } from "../lib/library";
import { riskOf } from "../lib/risky";
import { useCanWrite } from "../store/hooks";
import { store } from "../store/store";

interface Target {
  what: InitWhat;
  action: string;
  title: string;
  /** what goes, and what stays */
  body: string;
  button: string;
  done: string;
}

export const INIT_TARGETS: Target[] = [
  {
    what: "console",
    action: "/-action/initall",
    title: "The console",
    body:
      "Every setting of the mix goes back to its default: names, gains, EQ, dynamics, sends, routing, effects. " +
      "The scenes and presets stored in the console stay. tabula saves the settings as a scene file first.",
    button: "Initialize the console…",
    done: "The console is initialized. Its settings of before: Scene files, the last backup.",
  },
  {
    what: "show",
    action: "/-action/initshow",
    title: "The show",
    body: "The cues, scenes and snippets stored in the console are erased. The mix as it sounds now stays, and so do the presets.",
    button: "Erase the show…",
    done: "The show is erased: no cue, scene or snippet left in the console.",
  },
  {
    what: "library",
    action: "/-action/initlib",
    title: "The presets",
    body: "The channel, effect, routing and AES50 presets stored in the console are erased. The mix and the scenes stay.",
    button: "Erase the presets…",
    done: "The presets are erased.",
  },
];

export function InitConsole() {
  const can = useCanWrite();
  const [ask, setAsk] = useState<Target | null>(null);
  const [busy, setBusy] = useState(false);
  const risk = ask && riskOf(ask.action, 1);

  const run = async (t: Target) => {
    setAsk(null);
    setBusy(true);
    try {
      await libraryApi.init(t.what);
      store.toast(t.done);
    } catch (e) {
      const msg = e instanceof ApiError && e.status === 403 ? `${e.message}: arm writes first.` : (e as Error).message;
      store.toast(`${t.title}: ${msg}`, "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      {!can && <p className="warn-box">Initializing changes the console: it needs armed writes (top right).</p>}
      <section className="card">
        <header className="section-head">
          <h3>Initialize</h3>
        </header>
        <p className="muted">
          Starting over, as the console's own Setup → Initialize does. Each one asks before it goes, and cannot be undone from
          here. What tabula keeps on this computer (recorded sessions, scene files, the setlist, the accesses) is not touched.
        </p>
        <div className="init-list">
          {INIT_TARGETS.map((t) => (
            <div className="init-row" key={t.what}>
              <div className="init-text">
                <strong>{t.title}</strong>
                <span className="muted">{t.body}</span>
              </div>
              <button type="button" className="btn danger" disabled={!can || busy} onClick={() => setAsk(t)}>
                {t.button}
              </button>
            </div>
          ))}
        </div>
        <p className="muted lib-note">
          To go back to a known state rather than an empty one, load a scene file (Scene files tab) or recall a scene.
        </p>
      </section>
      {ask && risk && (
        <ConfirmDialog title={risk.title} confirm={risk.confirm} onCancel={() => setAsk(null)} onConfirm={() => void run(ask)}>
          <p>{risk.body}</p>
        </ConfirmDialog>
      )}
    </>
  );
}
