import { expect, it } from "vitest";
import { undoKey } from "./undokey";

const press = (key: string, ...mods: ("ctrlKey" | "metaKey" | "shiftKey" | "altKey")[]) =>
  undoKey({ key, ctrlKey: false, metaKey: false, shiftKey: false, altKey: false, ...Object.fromEntries(mods.map((m) => [m, true])) });

it("undoes with Ctrl+Z and redoes with Ctrl+Shift+Z or Ctrl+Y", () => {
  expect(press("z", "ctrlKey")).toBe("undo");
  expect(press("z", "metaKey")).toBe("undo");
  expect(press("Z", "ctrlKey")).toBe("undo"); // Caps Lock
  expect(press("Z", "ctrlKey", "shiftKey")).toBe("redo");
  expect(press("z", "metaKey", "shiftKey")).toBe("redo");
  expect(press("y", "ctrlKey")).toBe("redo");
});

it("leaves the other keys alone", () => {
  expect(press("z")).toBeNull();
  expect(press("Z", "shiftKey")).toBeNull();
  expect(press("z", "ctrlKey", "altKey")).toBeNull();
  expect(press("y", "metaKey")).toBeNull();
  expect(press("a", "ctrlKey")).toBeNull();
});
