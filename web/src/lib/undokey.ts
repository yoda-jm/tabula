type Keys = Pick<KeyboardEvent, "key" | "ctrlKey" | "metaKey" | "shiftKey" | "altKey">;

/** undoKey tells whether a key press asks to undo (Ctrl+Z, ⌘Z) or to redo (Ctrl+Shift+Z, ⌘⇧Z, Ctrl+Y). */
export function undoKey(e: Keys): "undo" | "redo" | null {
  if (e.altKey || !(e.ctrlKey || e.metaKey)) return null;
  const k = e.key.toLowerCase(); // "Z" with Shift or Caps Lock
  if (k === "z") return e.shiftKey ? "redo" : "undo";
  if (k === "y" && e.ctrlKey && !e.shiftKey) return "redo"; // ⌘Y is the browser's history
  return null;
}
