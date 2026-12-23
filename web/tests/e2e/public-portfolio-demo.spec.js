import { test, expect } from "@playwright/test";

test("two-minute synthetic document to action walkthrough", async ({
  page,
}) => {
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: /Less document confusion/ }),
  ).toBeVisible();
  await page.waitForTimeout(12000);
  await page.getByRole("link", { name: "Explore demo", exact: true }).click();
  await page.waitForTimeout(12000);
  await page.getByRole("checkbox", { name: /Client onboarding brief/ }).check();
  await page.waitForTimeout(10000);
  await page.getByRole("button", { name: "Analyze selected document" }).click();
  await page
    .getByRole("heading", { name: "What the brief tells us" })
    .scrollIntoViewIfNeeded();
  await page.waitForTimeout(14000);
  await page.getByText("Evidence 2 · page 2", { exact: true }).click();
  await page.waitForTimeout(16000);
  const action = page.locator(".action-card").first();
  await action.getByRole("button", { name: "Review & save" }).click();
  await action
    .getByLabel("Action title")
    .fill("Confirm budget, launch date, and approval contact");
  await page.waitForTimeout(14000);
  await action.getByRole("button", { name: "Confirm & save action" }).click();
  await page.waitForTimeout(10000);
  await action.getByRole("button", { name: "View saved action" }).click();
  await page
    .getByRole("heading", { name: "Your confirmed actions" })
    .scrollIntoViewIfNeeded();
  await page.waitForTimeout(12000);
  await page.getByRole("link", { name: "Product story", exact: true }).click();
  await page.waitForTimeout(15000);
});
