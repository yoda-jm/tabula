// The Access page when the machine is slow to answer.

import { expect, test } from "@playwright/test";

const ENGINEER = "http://127.0.0.1:8133";

test("a list asked before a person is added does not hide their code", async ({ page }) => {
  let held = 0;
  let release = () => {};
  const added = new Promise<void>((done) => (release = done));
  const late: Promise<void>[] = [];
  await page.route("**/api/access", async (route) => {
    if (route.request().method() !== "GET" || held++ > 0) return route.fallback();
    const old = await route.fetch(); // the list as it was
    late.push(added.then(() => route.fulfill({ response: old })));
  });
  await page.goto(`${ENGINEER}/#/access`);
  await page.getByPlaceholder("Theo").fill("Late");
  await page.getByLabel("Role").selectOption("viewer");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  const code = page.getByRole("img", { name: /^QR code of / });
  await expect(code).toBeVisible();
  const answered = page.waitForResponse((r) => r.url().endsWith("/api/access"));
  release();
  await answered;
  await Promise.all(late);
  await page.waitForTimeout(300); // time for the page to take the old list, if it did
  await expect(code).toBeVisible({ timeout: 1000 });

  await page.getByRole("listitem").filter({ hasText: "Late" }).getByRole("button", { name: "Delete" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click();
  await expect(page.getByRole("listitem").filter({ hasText: "Late" })).toHaveCount(0);
});
