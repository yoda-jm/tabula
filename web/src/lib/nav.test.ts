import { describe, expect, it } from "vitest";
import { navFor, navPages } from "./nav";
import { PAGES } from "./route";

describe("the menu", () => {
  it("shows the engineer every page, once", () => {
    expect([...navPages("engineer")].sort()).toEqual([...PAGES].sort());
  });
  it("keeps the pages used during the show in the bar", () => {
    expect(navFor("engineer").bar.map((n) => n.page)).toEqual(["mixer", "channel", "meters", "monitor", "mix", "fx", "scenes", "record", "cue"]);
  });
  it("gives a viewer their pages, without a menu for one", () => {
    const v = navFor("viewer");
    expect(v.bar.map((n) => n.page)).toEqual(["mixer", "channel", "meters", "browser"]);
    expect(v.more).toEqual([]);
  });
});
