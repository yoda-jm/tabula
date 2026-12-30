import type { Page } from "@playwright/test";
import { devices, expect, test } from "@playwright/test";

const ENGINEER = "http://127.0.0.1:8133";
const SEND = "Vx Paul in my mix"; // a fader of the demo scene
const phone = devices["iPhone 13"];

const fader = (page: Page, name: string) => page.getByRole("slider", { name, exact: true });

/** drag moves a fader up by dy pixels with a finger. */
async function drag(page: Page, name: string, dy: number) {
  const f = fader(page, name);
  await f.scrollIntoViewIfNeeded();
  const box = (await f.boundingBox())!;
  const x = box.x + box.width / 2;
  const y = box.y + box.height * 0.7;
  const cdp = await page.context().newCDPSession(page);
  const touch = (type: "touchStart" | "touchMove" | "touchEnd", at?: number) =>
    cdp.send("Input.dispatchTouchEvent", { type, touchPoints: at === undefined ? [] : [{ x, y: at }] });
  await touch("touchStart", y);
  for (let i = 1; i <= 10; i++) await touch("touchMove", y - (dy * i) / 10);
  await page.waitForTimeout(150); // held still: let go in full swing, the browser takes a tap that follows at once for the end of a fling
  await touch("touchEnd");
}

// The way of a musician: the engineer adds them and shows a QR code, the
// phone opens it, connects, and changes its own mix, and nothing else.
test("a musician connects a phone and changes their mix", async ({ browser }) => {
  const desk = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
  await desk.goto(`${ENGINEER}/#/access`);
  await expect(desk.getByRole("option", { name: "Bus 1 — Theo IEM" })).toBeAttached(); // the console is read
  await desk.getByPlaceholder("Theo").fill("Theo");
  await desk.getByLabel(/^Mix/).selectOption({ label: "Bus 1 — Theo IEM" });
  await desk.getByRole("button", { name: "Add", exact: true }).click();
  const label = await desk.getByRole("img", { name: /^QR code of / }).getAttribute("aria-label");
  const link = label!.replace("QR code of ", "");
  expect(new URL(link).hostname).not.toBe("127.0.0.1");

  // opening the link uses nothing up; the button connects
  const context = await browser.newContext(phone);
  const page = await context.newPage();
  const files: string[] = [];
  page.on("request", (r) => files.push(new URL(r.url()).pathname));
  await page.goto(link);
  await expect(page.getByRole("heading", { name: "Theo" })).toBeVisible();
  await page.getByRole("button", { name: "Connect" }).tap();
  await expect(page.getByRole("heading", { name: "Theo IEM" })).toBeVisible();
  await expect(page.getByRole("navigation")).toHaveCount(0); // their mix only
  expect(files.filter((f) => f.endsWith(".js"))).toHaveLength(1); // nor the console's pages to download
  await expect(desk.getByText(/connected at/)).toBeVisible();

  // two zones: the bar that slides through the sources stops before their own
  // volume, which goes down as far as the bar
  const bar = (await page.locator(".iem-overview").boundingBox())!;
  const master = (await page.locator(".iem-master").boundingBox())!;
  expect(bar.x + bar.width).toBeLessThan(master.x);
  expect(master.y + master.height).toBeCloseTo(bar.y + bar.height, 0);
  await expect(page.locator(".iem-cell span").first()).toBeHidden(); // colours alone: no room for the names

  // the mix is theirs: the engineer sees it change, from the console
  const before = await fader(page, SEND).getAttribute("aria-valuetext");
  await drag(page, SEND, 80);
  await expect(fader(page, SEND)).not.toHaveAttribute("aria-valuetext", before!);
  const after = (await fader(page, SEND).getAttribute("aria-valuetext"))!;
  await desk.goto(`${ENGINEER}/#/mix/1`);
  await expect(fader(desk, SEND)).toHaveAttribute("aria-valuetext", after);
  await expect(desk.locator(".iem-cell span").first()).toBeVisible(); // the names, on a wide screen

  const mute = page.getByRole("button", { name: "Mute Vx Paul", exact: true });
  await mute.tap();
  await expect(mute).toHaveAttribute("aria-pressed", "true");
  await expect(desk.getByRole("button", { name: "Mute Vx Paul", exact: true })).toHaveAttribute("aria-pressed", "true");

  // on its side, in the little height an app's own browser leaves: nothing to
  // scroll down to, their volume and its mute in view
  await page.setViewportSize({ width: 740, height: 250 });
  await expect.poll(() => page.locator(".main").evaluate((e) => e.scrollHeight - e.clientHeight)).toBe(0);
  for (const own of [fader(page, "My volume"), page.getByRole("button", { name: "Mute my mix" }), page.getByRole("button", { name: "Options" })]) {
    await expect(own).toBeInViewport({ ratio: 1 });
  }
  expect((await fader(page, "My volume").boundingBox())!.height).toBeGreaterThan(120);
  expect((await fader(page, SEND).boundingBox())!.height).toBeGreaterThan(120);
  await page.setViewportSize(phone.viewport);

  // nobody else's mix, whatever the page would ask
  const status = (path: string, data: object) => page.request.post(new URL(path, link).href, { data }).then((r) => r.status());
  expect(await status("/api/set", { addr: "/ch/12/mix/01/level", value: 0.5 })).toBe(204);
  expect(await status("/api/set", { addr: "/ch/12/mix/02/level", value: 0.5 })).toBe(403);
  expect(await status("/api/arm", { armed: true })).toBe(403);

  // the phone stays connected; the code does not work twice
  await page.reload();
  await expect(page.getByRole("heading", { name: "Theo IEM" })).toBeVisible();
  const other = await (await browser.newContext(phone)).newPage();
  await other.goto(link);
  await expect(other.getByRole("heading", { name: "This code does not work any more" })).toBeVisible();
  await other.goto(new URL("/", link).href);
  await expect(other.getByRole("heading", { name: "No access" })).toBeVisible();

  // removed by the engineer, the phone is out at once
  await desk.goto(`${ENGINEER}/#/access`);
  await desk.getByRole("listitem").filter({ hasText: "Theo" }).getByRole("button", { name: "Delete" }).click();
  await desk.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click();
  await expect(page.getByRole("heading", { name: "No access" })).toBeVisible();
});
