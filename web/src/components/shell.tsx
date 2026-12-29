// App shell pieces: confirmation dialog, toasts, connection pill, writes
// armed toggle, recording indicator, banners.

import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { api, editApi } from "../lib/api";
import { audioTrouble } from "../lib/audio";
import { linkQuality } from "../lib/link";
import { formatDuration } from "../lib/session";
import { undoKey } from "../lib/undokey";
import { useRecord, useSceneLoad, useStatus, useStream, useToasts, useUndo } from "../store/hooks";
import { store } from "../store/store";

export function ConfirmDialog(props: {
  title: string;
  children: ReactNode;
  confirm: string;
  /** a longer text: a wider dialog, whose body scrolls */
  wide?: boolean;
  /** not to be confirmed (yet) */
  disabled?: boolean;
  onConfirm(): void;
  onCancel(): void;
}) {
  const cancel = useRef<HTMLButtonElement>(null);
  const onCancel = useRef(props.onCancel);
  onCancel.current = props.onCancel;
  useEffect(() => {
    cancel.current?.focus(); // the safe choice has the focus
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onCancel.current();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, []);
  return (
    <div className="overlay" onClick={props.onCancel}>
      <div
        className={"dialog" + (props.wide ? " wide scrolls" : "")}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="dialog-title"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 id="dialog-title">{props.title}</h2>
        <div className="dialog-body">{props.children}</div>
        <div className="dialog-actions">
          <button ref={cancel} type="button" className="btn" onClick={props.onCancel}>
            Cancel
          </button>
          <button type="button" className="btn danger" disabled={props.disabled} onClick={props.onConfirm}>
            {props.confirm}
          </button>
        </div>
      </div>
    </div>
  );
}

export function Toasts() {
  const toasts = useToasts();
  return (
    <div className="toasts" role="status" aria-live="polite">
      {toasts.map((t) => (
        <button key={t.id} type="button" className={"toast " + t.kind} onClick={() => store.dismiss(t.id)}>
          {t.text}
        </button>
      ))}
    </div>
  );
}

export function ConnectionPill({ onClick }: { onClick(): void }) {
  const s = useStatus();
  const stream = useStream();
  let cls = "off";
  let text = "Not connected";
  const c = s.console;
  if (stream === "down") {
    cls = "bad";
    text = "tabula unreachable";
  } else if (s.connecting) {
    cls = "busy";
    text = c && c.total ? `Syncing ${Math.floor((100 * c.synced) / c.total)}%` : "Connecting…";
  } else if (c && !c.connected) {
    cls = "bad";
    text = `${c.info.name || c.addr}: no answer`;
  } else if (s.connected && c && s.local) {
    cls = "local";
    text = `Session ${s.local.session}`;
  } else if (s.connected && c) {
    cls = "ok";
    text = [c.info.name, c.info.model, c.info.firmware && "fw " + c.info.firmware].filter(Boolean).join(" · ");
  } else if (s.error) {
    cls = "bad";
    text = "Connection failed";
  }
  // a weak link (Wi-Fi) shows next to the console's name
  const link = s.connected && c?.link ? linkQuality(c.link) : null;
  const title = [c?.addr ?? s.error ?? "", link && "Link: " + link.detail].filter(Boolean).join("\n");
  return (
    <button type="button" className={"pill " + cls} onClick={onClick} title={title}>
      <span className="dot" aria-hidden />
      <span className="pill-text">{text}</span>
      {link && link.level !== "ok" && <span className={"pill-link " + link.level}>{link.short}</span>}
      {s.connecting && c && c.total > 0 && (
        <span className="pill-progress" style={{ width: `${(100 * c.synced) / c.total}%` }} aria-hidden />
      )}
    </button>
  );
}

export function ArmControl() {
  const s = useStatus();
  const load = useSceneLoad();
  const [asking, setAsking] = useState(false);
  const armed = !!s.console?.armed;
  // disarmed while a scene file loads: tabula sends it to its end first
  const pending = armed && !!load && !load.done && !!load.disarm_after;
  const set = async (on: boolean) => {
    setAsking(false);
    try {
      const st = await api.arm(on);
      store.setStatus(st);
      if (!on && st.console?.armed) {
        store.toast(`Writes disarm once ${load?.file ?? "the scene file"} is fully loaded: half a scene would be worse.`, "warn");
      }
    } catch (e) {
      store.toast(`Arm: ${(e as Error).message}`, "error");
    }
  };
  return (
    <>
      <button
        type="button"
        className={"arm " + (armed ? "armed" : "safe")}
        aria-pressed={armed}
        disabled={!s.connected}
        onClick={() => (pending ? void set(true) : armed ? void set(false) : setAsking(true))}
        title={
          pending
            ? "A scene file is being sent to the console: writes disarm once it is fully loaded. Click to keep them armed."
            : armed
              ? "Writes go to the console. Click to go back to read-only."
              : "Read-only. Click to arm writes."
        }
      >
        <span className="arm-state">{armed ? "WRITES ARMED" : "READ-ONLY"}</span>
        <span className="arm-action">{pending ? "Disarms after the load" : armed ? "Disarm" : "Arm"}</span>
      </button>
      {asking && (
        <ConfirmDialog title="Arm writes?" confirm="Arm writes" onConfirm={() => void set(true)} onCancel={() => setAsking(false)}>
          <p>
            <strong>Writes go to the live console.</strong> Every fader, button and field you touch changes the sound at once,
            for every other remote app too.
          </p>
          <p className="muted">Connected to {s.console?.info.name || s.console?.addr}.</p>
        </ConfirmDialog>
      )}
    </>
  );
}

/**
 * UndoButtons are Undo and Redo. Undo undoes the engineer's last change made
 * from tabula, newest first (a fader drag is one change), and Redo does it
 * again; outside a text field, Ctrl+Z and Ctrl+Shift+Z (⌘Z, ⌘⇧Z) or Ctrl+Y
 * do it too. Recalls and loads are not undone here: their backups are.
 * Redo stays in place when there is nothing to redo, so that Undo does not
 * move under a finger that taps it several times.
 */
export function UndoButtons() {
  const u = useUndo();
  const s = useStatus();
  const [busy, setBusy] = useState(false);
  const armed = !!s.console?.armed;
  const canUndo = armed && !!u?.count && !busy;
  const canRedo = armed && !!u?.redo_count && !busy;
  const run = useRef<(redo: boolean) => void>(() => {});
  run.current = async (redo) => {
    if (!(redo ? canRedo : canUndo)) return;
    setBusy(true);
    const what = redo ? u?.redo : u?.what;
    try {
      store.setUndo(await (redo ? editApi.redo() : editApi.undo()));
      store.toast(`${redo ? "Redone" : "Undone"}: ${what}`);
    } catch (e) {
      store.toast(`${redo ? "Redo" : "Undo"}: ${(e as Error).message}`, "error");
    } finally {
      setBusy(false);
    }
  };
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const which = undoKey(e);
      if (!which) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return; // the field's own undo
      e.preventDefault();
      run.current(which === "redo");
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);
  if (!u) return null;
  const arm = armed ? "" : " (arm writes first)";
  const undoTitle = !u.count ? "Nothing to undo" : `Undo ${u.what}${arm} · Ctrl+Z`;
  const redoTitle = !u.redo_count ? "Nothing to redo" : `Redo ${u.redo}${arm} · Ctrl+Shift+Z`;
  return (
    <>
      <button type="button" className="btn undo" disabled={!canUndo} onClick={() => run.current(false)} title={undoTitle} aria-label={undoTitle}>
        <span aria-hidden>↶</span>
        <span className="undo-text">Undo{u.count > 1 ? ` (${u.count})` : ""}</span>
      </button>
      <button type="button" className="btn undo" disabled={!canRedo} onClick={() => run.current(true)} title={redoTitle} aria-label={redoTitle}>
        <span aria-hidden>↷</span>
        <span className="undo-text">Redo{u.redo_count > 1 ? ` (${u.redo_count})` : ""}</span>
      </button>
    </>
  );
}

/**
 * StreamBanner is a bar on every page while the event stream to tabula is
 * down: the values and meters shown are not live (the meters are cleared).
 */
export function StreamBanner() {
  const stream = useStream();
  if (stream !== "down") return null;
  return (
    <div className="stream-banner" role="alert">
      Connection lost — reconnecting…
    </div>
  );
}

/**
 * UpdateBanner asks to reload a page opened before tabula was updated (a
 * phone left open while the laptop got a new tabula): it still runs the old
 * GUI, which may not match the new tabula.
 */
export function UpdateBanner() {
  const s = useStatus();
  const was = store.firstVersion;
  if (!was || !s.version || s.version === was) return null;
  return (
    <div className="audio-banner warn update-banner" role="status">
      <strong>tabula was updated</strong>
      <span className="audio-banner-text">
        {was} → {s.version}: reload the page to use the new version.
      </span>
      <button type="button" className="btn" onClick={() => location.reload()}>
        Reload
      </button>
    </div>
  );
}

/**
 * AudioBanner is a bar under the navigation, on every page, while the audio
 * of a recording is not recorded (red) or in trouble (amber): the header's
 * REC is easy to miss during a show.
 */
export function AudioBanner({ onOpen }: { onOpen?: () => void }) {
  const r = useRecord();
  const trouble = r?.recording ? audioTrouble(r.audio) : null;
  if (!trouble) return null;
  const failed = trouble.level === "failed";
  const title = { failed: "⚠ The audio is NOT recorded", recovering: "⚠ The audio stopped", silent: "⚠ Every track is silent", warn: "⚠ Audio" }[
    trouble.kind
  ];
  const text = /[.!?]$/.test(trouble.text) ? trouble.text : trouble.text + ".";
  return (
    <div className={"audio-banner " + trouble.level} role="alert">
      <strong>{title}</strong>
      <span className="audio-banner-text">
        {trouble.kind === "failed" ? `${text} The console still is.` : trouble.kind === "recovering" ? `${text} Silence stands for the gap in the tracks.` : trouble.text}
      </span>
      {onOpen && (
        <button type="button" className="btn" onClick={onOpen}>
          {failed ? "Fix it" : "See"} on the Record page
        </button>
      )}
    </div>
  );
}

/** RecIndicator shows a red REC with the elapsed time while recording (and replay progress). */
export function RecIndicator({ onClick }: { onClick(): void }) {
  const r = useRecord();
  const [, tick] = useState(0);
  useEffect(() => {
    if (!r?.recording) return;
    const t = setInterval(() => tick((n) => n + 1), 500);
    return () => clearInterval(t);
  }, [r?.recording]);
  if (!r) return null;
  if (r.recording) {
    const elapsed = store.recordElapsed();
    const trouble = audioTrouble(r.audio);
    return (
      <button
        type="button"
        className={"rec" + (trouble?.level === "failed" ? " no-audio" : "")}
        onClick={onClick}
        title={trouble ? `Recording. Audio: ${trouble.text}` : "Recording"}
      >
        <span className="rec-dot" aria-hidden />
        REC <span className="rec-time">{formatDuration(elapsed)}</span>
        {trouble?.level === "failed" ? (
          <span className="rec-warn">{{ failed: "⚠ NO AUDIO", recovering: "⚠ AUDIO LOST", silent: "⚠ SILENT", warn: "" }[trouble.kind]}</span>
        ) : (
          trouble && <span aria-label={`audio: ${trouble.text}`}> ⚠</span>
        )}
      </button>
    );
  }
  if (r.replaying) {
    return (
      <button type="button" className="rec replay" onClick={onClick} title={`Replaying ${r.replay_of}`}>
        ▶ REPLAY <span className="rec-time">{formatDuration(r.replay_at ?? 0)}</span>
      </button>
    );
  }
  return null;
}
