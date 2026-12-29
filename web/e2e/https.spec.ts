import type { Page } from "@playwright/test";
import { devices, expect, test } from "@playwright/test";

const ENGINEER = "http://127.0.0.1:8133";

/** proceed opens url past the browser's warning about tabula's own certificate, as a person does. */
async function proceed(page: Page, url: string) {
  await expect(page.goto(url)).rejects.toThrow(/ERR_CERT_AUTHORITY_INVALID/);
  await page.locator("#details-button").click();
  await page.locator("#proceed-link").click();
}

// The way of an engineer's tablet: its code leads to HTTPS, the browser
// warns once, and what gives access never goes over plain HTTP.
test("an engineer's tablet connects over HTTPS", async ({ browser }) => {
  const desk = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
  await desk.goto(`${ENGINEER}/#/access`);
  await desk.getByPlaceholder("Theo").fill("Front of house");
  await desk.getByLabel("Role").selectOption("engineer");
  await desk.getByRole("button", { name: "Add", exact: true }).click();
  const label = await desk.getByRole("img", { name: /^QR code of / }).getAttribute("aria-label");
  const link = label!.replace("QR code of ", "");
  expect(link).toMatch(/^https:.*:8543\/a\//);
  await expect(desk.getByText("tabula makes its own certificate")).toBeVisible();

  const context = await browser.newContext({ ...devices["Galaxy Tab S9"], ignoreHTTPSErrors: false });
  const page = await context.newPage();
  await proceed(page, link);
  await page.getByRole("button", { name: "Connect" }).click();
  const arm = page.getByRole("button", { name: /Arm/ });
  await expect(arm).toBeVisible(); // the engineer's top bar: state and events are there
  await expect(desk.getByText(/connected at/)).toBeVisible();
  expect(await page.evaluate("isSecureContext")).toBe(true); // it can keep the screen on

  // the warning does not come back, and the tablet stays connected
  await page.reload();
  await expect(arm).toBeVisible();

  // its cookie stays off plain HTTP, on the same machine
  const cookies = await context.cookies();
  expect(cookies.filter((c) => !c.secure)).toEqual([]);
  const plain = `http://${new URL(link).hostname}:8133/`;
  const sent = page.waitForRequest((r) => r.url() === `${plain}api/whoami`);
  await page.goto(plain);
  expect((await (await sent).allHeaders()).cookie).toBeUndefined();
  await expect(page.getByRole("heading", { name: "No access" })).toBeVisible();

  await desk.getByRole("listitem").filter({ hasText: "Front of house" }).getByRole("button", { name: "Delete" }).click();
  await desk.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click();
});
