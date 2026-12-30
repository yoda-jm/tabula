import type { Page } from "@playwright/test";
import { expect, test } from "@playwright/test";

const ENGINEER = "http://127.0.0.1:8133";
const RARE = /\/assets\/(RoutingPage|PatchListPage|AccessPage|GuidedPage|BrowserPage|patchbay)-[^/]*\.js$/;

const more = (page: Page) => page.getByRole("button", { name: /^More pages/ });

async function open(page: Page) {
  await page.goto(`${ENGINEER}/#/mixer`);
  await expect(page.getByRole("link", { name: "Mixer", exact: true })).toBeVisible();
}

async function pick(page: Page, name: RegExp) {
  await more(page).tap();
  await page.getByRole("navigation").getByRole("link", { name }).tap();
}

test("the pages of the show are one tap away on a phone", async ({ page }) => {
  await open(page);
  for (const name of ["Mixer", "Channel", "Meters", "Monitor", "In-ears", "FX", "Scenes", "Record", "CUE"]) {
    await expect(page.getByRole("navigation").getByRole("link", { name: new RegExp(`^${name}`) })).toBeInViewport({ ratio: 1 });
  }
  await expect(page.getByRole("link", { name: /^Routing/ })).toBeHidden();
  await pick(page, /^Check/);
  await expect(more(page)).toHaveText(/Check/); // where one is
  await expect(page.getByRole("link", { name: /^Routing/ })).toBeHidden(); // the menu closed
});

// A phone on its side, in the little height an app's own browser leaves.
test("the mixer fits a phone on its side", async ({ page }) => {
  await page.setViewportSize({ width: 740, height: 250 });
  await open(page);
  const over = () => page.locator("html, .main").evaluateAll((all) => Math.max(...all.map((e) => e.scrollHeight - e.clientHeight)));
  await expect(page.getByRole("slider", { name: "Ch 01 fader" })).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole("button", { name: /^Mute Ch 01/ })).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole("button", { name: /^Solo Ch 01/ })).toBeInViewport({ ratio: 1 });
  expect((await page.getByRole("slider", { name: "Ch 01 fader" }).boundingBox())!.height).toBeGreaterThan(100);
  expect(await over()).toBe(0);
  // the pages of the show are in the menu
  await pick(page, /^In-ears/);
  await page.getByRole("combobox", { name: "In-ear mix" }).selectOption({ label: "Bus 1 — Theo IEM" });
  await expect(page.getByRole("slider", { name: "My volume" })).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole("button", { name: "Mute my mix" })).toBeInViewport({ ratio: 1 });
  expect(await over()).toBe(0);
});

// Wi-Fi lost, or tabula updated (the files of the old version gone): a page
// left open for a while has them all already.
test("a page open for a moment needs no file any more", async ({ page }) => {
  const missing = new Set(["RoutingPage", "PatchListPage", "AccessPage", "GuidedPage", "BrowserPage"]);
  page.on("requestfinished", (r) => {
    const m = RARE.exec(r.url());
    if (m) missing.delete(m[1]);
  });
  await open(page);
  await expect.poll(() => [...missing], { timeout: 20_000 }).toEqual([]);
  await page.waitForTimeout(500); // the last one runs
  await page.route("**/assets/**", (r) => r.abort());
  for (const name of [/^Routing/, /^Access/, /^Patch list/, /^Soundcheck/, /^Browser/]) {
    await pick(page, name);
    await expect(page.locator("main .page").first(), String(name)).toBeVisible();
    await expect(page.locator(".not-loaded")).toHaveCount(0);
  }
});

test("a page that does not load says so, and comes when the network does", async ({ page }) => {
  await page.route(RARE, (r) => r.abort());
  await open(page);
  await pick(page, /^Routing/);
  await expect(page.getByText(/Still trying/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Reload" })).toBeVisible();
  // the rest goes on
  await page.getByRole("link", { name: "Meters", exact: true }).tap();
  await expect(page.locator("main .page").first()).toBeVisible();
  await pick(page, /^Routing/);
  await expect(page.locator("main .page")).toHaveCount(0);
  await page.unroute(RARE);
  await expect(page.locator("main .page").first()).toBeVisible();
});
