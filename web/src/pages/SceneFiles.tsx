// The Scenes page's Scene files tab: the .scn files kept on the machine
// running tabula. A file is sent to the console (as the editors' PC →
// Mixer does), the console's settings are saved as one, and a file of this
// computer (GVO-2026.scn from M32-Edit, a USB stick…) is kept with them.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { ConfirmDialog } from "../components/shell";
import { ApiError } from "../lib/api";
import { formatBytes } from "../lib/audio";
import { previewOf } from "../lib/scenechanges";
import type { SceneChanges } from "../lib/scenechanges";
import type { SceneFile, SceneFiles as Listing } from "../lib/scenefiles";
import { headerOf, isBackup, looksLikeScene, sceneFileName, sceneFilesApi } from "../lib/scenefiles";
import { useCanWrite, useSceneLoad, useStatus } from "../store/hooks";
import { lookup } from "../store/lookup";
import { store } from "../store/store";

/** KEEP_BACKUPS is how many backups tabula keeps (keepBackups in pkg/webapi/scenebackup.go). */
const KEEP_BACKUPS = 30;

interface Ask {
  title: string;
  confirm: string;
  body: ReactNode;
  go(): Promise<void>;
}

export function SceneFiles() {
  const [list, setList] = useState<Listing | null>(null);
  const [error, setError] = useState("");
  const [ask, setAsk] = useState<Ask | null>(null);
  const [preview, setPreview] = useState<SceneFile | null>(null);
  const can = useCanWrite();
  const status = useStatus();
  const loading = useSceneLoad();
  const busy = !!loading && !loading.done;
  const files = (list?.files ?? []).filter((f) => !isBackup(f.file));
  const backups = (list?.files ?? []).filter((f) => isBackup(f.file)).reverse(); // newest first

  const refresh = useCallback(async () => {
    try {
      const l = await sceneFilesApi.list();
      setList(l);
      setError("");
      if (l.loading) store.setSceneLoad(l.loading);
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);
  useEffect(() => {
    void refresh();
  }, [refresh]);

  /** act runs a command, toasts how it went, and refreshes the list; it tells whether it worked. */
  const act = async (what: string, f: () => Promise<unknown>): Promise<boolean> => {
    setAsk(null);
    try {
      await f();
      store.toast(`${what}: done.`);
      return true;
    } catch (e) {
      const msg = e instanceof ApiError && e.status === 403 ? `${e.message}: arm writes first.` : (e as Error).message;
      store.toast(`${what}: ${msg}`, "error");
      return false;
    } finally {
      void refresh();
    }
  };

  const load = (f: SceneFile) =>
    void act(`Load ${f.name || f.file} into the console`, async () => {
      const p = await sceneFilesApi.load(f.file);
      store.setSceneLoad(p);
      if (p.error) throw new Error(p.error);
    });

  return (
    <>
      <OpenFile files={list?.files ?? []} ask={setAsk} act={act} />
      <SaveFile files={list?.files ?? []} connected={status.connected} ask={setAsk} act={act} />
      <section className="card">
        <header className="section-head">
          <h3>
            Scene files <span className="muted">({files.length})</span>
          </h3>
          <button type="button" className="btn" onClick={() => void refresh()}>
            Refresh
          </button>
        </header>
        {list && (
          <p className="muted">
            In <code className="wrap">{list.dir}</code> on the machine running tabula (<code>-scenes</code>).
          </p>
        )}
        {error && <p className="error">{error}</p>}
        <LoadProgress />
        {list && !files.length && <p className="muted">No scene file yet: open one from this computer, or save the console's settings.</p>}
        <div className="slots">
          {files.map((f) => (
            <FileRow key={f.file} f={f} connected={status.connected} busy={busy} onLoad={setPreview} ask={setAsk} />
          ))}
        </div>
        {!can && files.length ? <p className="muted lib-note">Load… shows what a file changes; sending it to the console needs armed writes.</p> : null}
      </section>
      {(backups.length > 0 || list?.backup_error) && (
        <section className="card">
          <details>
            <summary className="section-head">
              <h3>
                Backups <span className="muted">({backups.length})</span>
              </h3>
            </summary>
            <p className="muted">
              The console's settings as they were before a scene file load, a replay, a recall, a load from the USB stick or an
              undo, saved by tabula. Load one to put the console back as it was. The newest {KEEP_BACKUPS} are kept.
            </p>
            <div className="slots">
              {backups.map((f) => (
                <FileRow key={f.file} f={f} connected={status.connected} busy={busy} onLoad={setPreview} ask={setAsk} />
              ))}
            </div>
          </details>
          {list?.backup_error && <p className="error">{list.backup_error}</p>}
        </section>
      )}
      {preview && (
        <LoadDialog
          key={preview.file}
          f={preview}
          can={can}
          onCancel={() => setPreview(null)}
          onLoad={() => {
            setPreview(null);
            load(preview);
          }}
        />
      )}
      {ask && (
        <ConfirmDialog title={ask.title} confirm={ask.confirm} onCancel={() => setAsk(null)} onConfirm={() => void act(ask.title.replace(/\?$/, ""), ask.go)}>
          {ask.body}
        </ConfirmDialog>
      )}
    </>
  );
}

/** LoadDialog says what a scene file changes on the console, then loads it. Looking needs no armed writes. */
function LoadDialog({ f, can, onCancel, onLoad }: { f: SceneFile; can: boolean; onCancel(): void; onLoad(): void }) {
  const [changes, setChanges] = useState<SceneChanges | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let gone = false;
    sceneFilesApi.changes(f.file).then(
      (c) => !gone && setChanges(c),
      (e: Error) => !gone && setError(e.message),
    );
    return () => {
      gone = true;
    };
  }, [f.file]);
  return (
    <ConfirmDialog
      title={`Load ${f.name || f.file} into the console?`}
      confirm="Load"
      wide
      disabled={!can || (!changes && !error)}
      onCancel={onCancel}
      onConfirm={onLoad}
    >
      {!can && <p className="note">To load it, arm writes first.</p>}
      {error ? (
        <p className="error">What it changes could not be told: {error}</p>
      ) : changes ? (
        <Changes changes={changes} />
      ) : (
        <p className="muted">Comparing with the console…</p>
      )}
      <p className="muted">
        Everything changes at once, without the console's scene safes. The current settings are saved first, under Backups.
      </p>
    </ConfirmDialog>
  );
}

/** SHOWN is how many changes of a kind are named at the top; the others are in the full list. */
const SHOWN = 6;

const plural = (n: number, what: string) => `${n} ${what}${n === 1 ? "" : "s"}`;

/** Changes shows what a scene file changes: what to check first, then every parameter by strip. */
export function Changes({ changes }: { changes: SceneChanges }) {
  // the names as they were when the file was compared
  const p = useMemo(() => previewOf(lookup, changes.changes), [changes]);
  return (
    <div className="changes">
      {p.count ? (
        <p>
          <strong>{plural(p.count, "setting")} will change</strong> on the console as it is now.
        </p>
      ) : (
        <p>
          <strong>Nothing changes:</strong> the console is already set as this file.
        </p>
      )}
      {p.highlights.length > 0 && (
        <dl className="changes-first">
          {p.highlights.map((h) => (
            <div key={h.label} className={h.hot ? "hot" : undefined}>
              <dt>
                {h.label} <span className="muted">({h.items.length})</span>
              </dt>
              <dd>
                {h.items.slice(0, SHOWN).map((t, i) => (
                  <span key={i}>{t}</span>
                ))}
                {h.items.length > SHOWN && <span className="muted">and {h.items.length - SHOWN} more</span>}
              </dd>
            </div>
          ))}
        </dl>
      )}
      {p.count > 0 && (
        <details>
          <summary>Every change, strip by strip</summary>
          {p.groups.map((g) => (
            <details key={g.id} className="changes-group">
              <summary>
                {g.label} <span className="muted">({g.items.length})</span>
              </summary>
              <ul>
                {g.items.map((it, i) => (
                  <li key={i}>
                    <span>{it.label}</span>
                    <span>
                      <span className="muted">{it.before} →</span> {it.after}
                    </span>
                  </li>
                ))}
              </ul>
            </details>
          ))}
        </details>
      )}
      {changes.skipped?.length ? (
        <details>
          <summary className="note">{plural(changes.skipped.length, "line")} will be skipped: not known by this console, or no scene setting</summary>
          <pre className="skipped">{changes.skipped.join("\n")}</pre>
        </details>
      ) : null}
    </div>
  );
}

/** FileRow is one scene file: Load, download, delete. */
function FileRow(props: { f: SceneFile; connected: boolean; busy: boolean; onLoad(f: SceneFile): void; ask(a: Ask): void }) {
  const { f } = props;
  const loading = useSceneLoad();
  return (
    <div className="slot scene-file">
      <div className="slot-head">
        <span className="slot-name static">
          <strong>{f.name || f.file}</strong>
          {f.note && <span className="muted slot-note">{f.note}</span>}
          <span className="muted slot-note">
            {f.file} · {formatBytes(f.size)} · {new Date(f.modified).toLocaleString()}
          </span>
        </span>
        <button type="button" className="btn primary" disabled={!props.connected || props.busy} onClick={() => props.onLoad(f)}>
          {loading && !loading.done && loading.file === f.file ? "Loading…" : "Load…"}
        </button>
        <a className="btn" href={sceneFilesApi.downloadUrl(f.file)} download={f.file} title="Download the file">
          ⤓
        </a>
        <button
          type="button"
          className="btn danger"
          aria-label={`Delete ${f.file}`}
          title="Delete the file"
          onClick={() =>
            props.ask({
              title: `Delete ${f.file}?`,
              confirm: "Delete",
              body: <p>The file is removed from the machine running tabula. The console keeps its settings.</p>,
              go: () => sceneFilesApi.remove(f.file),
            })
          }
        >
          ✕
        </button>
      </div>
    </div>
  );
}

/** LoadProgress shows the file being sent to the console, then how it went. */
function LoadProgress() {
  const p = useSceneLoad();
  if (!p) return null;
  const frac = p.total ? p.sent / p.total : 0;
  return (
    <div className={"scene-progress" + (p.error ? " failed" : "")} role="status">
      {!p.done ? (
        <p>
          Loading <strong>{p.file}</strong> into the console…
          {p.disarm_after && " Writes disarm once it is fully loaded."}
        </p>
      ) : p.error ? (
        <p className="error">
          {p.file}: {p.error}
        </p>
      ) : (
        <p>
          <strong>{p.file}</strong> loaded: {p.sent} lines.{p.disarm_after && " Writes are disarmed."}
          {p.backup && (
            <span className="muted">
              {" "}
              The settings before it are in <code>{p.backup}</code>.
            </span>
          )}
        </p>
      )}
      {!p.done && (
        <div className="progress" role="progressbar" aria-valuemin={0} aria-valuemax={p.total} aria-valuenow={p.sent}>
          <div className="progress-bar" style={{ width: `${frac * 100}%` }} />
          <span className="progress-text">
            {p.sent} / {p.total}
          </span>
        </div>
      )}
      {p.skipped?.length ? (
        <details>
          <summary className="note">
            {p.skipped.length} line{p.skipped.length === 1 ? "" : "s"} skipped: this console does not know them (another model
            or firmware), or they are not scene settings
          </summary>
          <pre className="skipped">{p.skipped.join("\n")}</pre>
        </details>
      ) : null}
    </div>
  );
}

interface FormProps {
  files: SceneFile[];
  ask(a: Ask): void;
  act(what: string, f: () => Promise<unknown>): Promise<boolean>;
}

/** OpenFile keeps a scene file of this computer with the others. */
function OpenFile({ files, ask, act }: FormProps) {
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState("");
  const open = async (file: File) => {
    setError("");
    const text = await file.text();
    if (!looksLikeScene(text)) {
      setError(`${file.name} is not a scene file (#4.0# "name" … then /ch/01/config …).`);
      return;
    }
    const name = /\.scn$/i.test(file.name) ? file.name : sceneFileName(headerOf(text)?.name || file.name);
    const keep = (replace: boolean) => act(`Keep ${name}`, () => sceneFilesApi.keep(name, text, replace));
    if (files.some((f) => f.file === name)) {
      ask({
        title: `Replace ${name}?`,
        confirm: "Replace",
        body: <p>A scene file of this name is kept already: it is replaced by the one opened.</p>,
        go: () => sceneFilesApi.keep(name, text, true),
      });
    } else void keep(false);
  };
  return (
    <section className="card">
      <h3 className="save-title">Open a scene file</h3>
      <div className="row">
        <span className="grow muted">
          A .scn file of this computer (saved by the console on a USB stick, by M32-Edit or X32-Edit): it is kept with the
          others, then Load sends it to the console.
        </span>
        <input
          ref={input}
          type="file"
          accept=".scn,text/plain"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = ""; // the same file can be opened again
            if (f) void open(f);
          }}
        />
        <button type="button" className="btn" onClick={() => input.current?.click()}>
          Open a file…
        </button>
      </div>
      {error && <p className="error">{error}</p>}
    </section>
  );
}

/** SaveFile saves the console's settings as a scene file. */
function SaveFile({ files, connected, ask, act }: FormProps & { connected: boolean }) {
  const [name, setName] = useState("");
  const [note, setNote] = useState("");
  const file = sceneFileName(name);
  const taken = !!name.trim() && files.some((f) => f.file === file);
  const save = (replace: boolean) =>
    sceneFilesApi.save(name.trim(), note.trim(), replace).then(() => {
      setName("");
      setNote("");
    });
  return (
    <section className="card">
      <h3 className="save-title">Save the console's settings as a file</h3>
      <form
        className="row"
        onSubmit={(e) => {
          e.preventDefault();
          if (!name.trim()) return;
          if (taken) {
            ask({
              title: `Replace ${file}?`,
              confirm: "Replace",
              body: <p>The file is replaced by the console's current settings.</p>,
              go: () => save(true),
            });
          } else void act(`Save ${file}`, () => save(false));
        }}
      >
        <label className="grow">
          <span className="field-label">Name</span>
          <input className="input" type="text" value={name} maxLength={31} placeholder="GVO-2026" onChange={(e) => setName(e.target.value)} />
        </label>
        <label className="grow">
          <span className="field-label">Note (optional)</span>
          <input className="input" type="text" value={note} maxLength={31} onChange={(e) => setNote(e.target.value)} />
        </label>
        <button type="submit" className="btn" disabled={!connected || !name.trim()}>
          {taken ? "Replace" : "Save"}
        </button>
      </form>
      {name.trim() && <p className="muted">As {file}. Reading the console needs no armed writes.</p>}
    </section>
  );
}
