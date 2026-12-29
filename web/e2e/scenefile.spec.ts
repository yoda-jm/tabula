// Loading a scene file: what it changes is told before anything is sent,
// even with writes disarmed, then the load does it.

import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";

const ENGINEER = "http://127.0.0.1:8133";

test("the engineer sees what a scene file changes, then loads it", async ({ page }) => {
  const lines = readFileSync("../testdata/scenes/demo.scn", "utf8").split("\n");
  const kick = lines.find((x) => x.startsWith("/ch/31/config "))!;
  const scn = ['#4.0# "Small change" "" %000000000 1', kick.replace(/"[^"]*"/, '"Preview"'), "/headamp/062 +0.0 ON", ""].join("\n");
  const put = await page.request.put(`${ENGINEER}/api/scenefiles/small.scn?replace=1`, { data: scn, headers: { "Content-Type": "text/plain" } });
  expect(put.status()).toBe(204);
  const name = async () => {
    const r = await page.request.get(`${ENGINEER}/api/state?prefix=/ch/31/config`);
    return r.text();
  };

  await page.goto(`${ENGINEER}/#/scenes`);
  await page.getByRole("button", { name: "Scene files" }).or(page.getByRole("tab", { name: "Scene files" })).first().click();
  const load = page.locator(".scene-file").filter({ hasText: "small.scn" }).getByRole("button", { name: "Load…" });
  const dialog = page.getByRole("alertdialog");

  // disarmed: it can be looked at, not loaded
  await load.click();
  await expect(dialog.getByText("+48 V turned on")).toBeVisible();
  await expect(dialog.getByText("AES50 A 31 · Ch 31 Preview")).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Load" })).toBeDisabled();
  await dialog.getByRole("button", { name: "Cancel" }).click();
  expect(await name()).not.toContain("Preview");

  await page.request.post(`${ENGINEER}/api/arm`, { data: { armed: true } });
  try {
    await load.click();
    await dialog.getByRole("button", { name: "Load" }).click();
    await expect(page.getByText(/small\.scn loaded/)).toBeVisible();
    expect(await name()).toContain("Preview");
    await load.click();
    await expect(dialog.getByText("Nothing changes:")).toBeVisible();
    await dialog.getByRole("button", { name: "Cancel" }).click();
  } finally {
    await page.request.post(`${ENGINEER}/api/arm`, { data: { armed: false } }); // as the other tests expect it
  }
});
