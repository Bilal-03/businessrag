import { test, expect } from "@playwright/test";

test("public demo completes an isolated evidence-to-action journey and resets", async ({
  page,
}) => {
  const apiCalls = [];
  page.on("request", (request) => {
    if (/\/api\/|\/rest\/v1\/|\/auth\/v1\//.test(request.url()))
      apiCalls.push(request.url());
  });
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: /Less document confusion/ }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Explore demo", exact: true }).click();
  await expect(page.getByText("PREPARED DEMO", { exact: true })).toBeVisible();
  await page.getByRole("checkbox", { name: /Client onboarding brief/ }).check();
  await page.getByRole("button", { name: "Analyze selected document" }).click();
  await page.getByText("Evidence 2 · page 2", { exact: true }).click();
  await expect(page.locator(".demo-evidence blockquote").last()).toBeVisible();
  const action = page.locator(".action-card").first();
  await action.getByRole("button", { name: "Review & save" }).click();
  await action
    .getByLabel("Action title")
    .fill("Confirm scope with Cedar & Co.");
  await action.getByRole("button", { name: "Confirm & save action" }).click();
  await action.getByRole("button", { name: "View saved action" }).click();
  await expect(
    page.getByRole("region", { name: "Saved demo actions" }),
  ).toContainText("Confirm scope with Cedar & Co.");
  await expect(
    page.getByRole("region", { name: "Saved demo actions" }),
  ).toContainText("Original evidence · page 2");
  await page.getByRole("button", { name: "Reset demo" }).click();
  await expect(
    page.getByRole("region", { name: "Saved demo actions" }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Analyze selected document" }),
  ).toBeDisabled();
  expect(apiCalls).toHaveLength(0);
});

test("demo mobile layout fits the viewport and keyboard skip link retains the demo", async ({
  page,
}) => {
  await page.setViewportSize({ width: 393, height: 852 });
  await page.goto("/#demo");
  await page.keyboard.press("Tab");
  await expect(
    page.getByRole("link", { name: "Skip to main content" }),
  ).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/#demo$/);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await expect(
    page.getByRole("checkbox", { name: /Client onboarding brief/ }),
  ).toBeVisible();
});

test("workflow events preserve anonymous correlation and reject private payloads", async ({
  page,
}) => {
  await page.goto("/#demo");
  await page.evaluate(() => {
    window.workflowEvents = [];
    window.addEventListener("bizguide:analytics", (event) =>
      window.workflowEvents.push(event.detail),
    );
  });
  await page.getByRole("checkbox", { name: /Client onboarding brief/ }).check();
  await page.getByRole("button", { name: "Analyze selected document" }).click();
  await page.getByText("Evidence 1 · page 1", { exact: true }).click();
  await expect.poll(() =>
    page.evaluate(() => window.workflowEvents.map((event) => event.name)),
  ).toEqual([
    "analysis_started",
    "supported_answer_received",
    "evidence_opened",
  ]);
  const events = await page.evaluate(() => window.workflowEvents);
  expect(
    new Set(events.map((event) => event.properties.workflow_id)).size,
  ).toBe(1);
  expect(
    events.every((event) => event.properties.traffic_type === "demo"),
  ).toBe(true);
  const safe = await page.evaluate(async () => {
    const { safeProperties } = await import("/src/lib/observability.js");
    return safeProperties({
      prompt: "private",
      document_text: "private",
      file_name: "private.pdf",
      email: "private@example.com",
      arbitrary: "private",
      traffic_type: "demo",
      citation_count: 2,
    });
  });
  expect(safe).toEqual({ traffic_type: "demo", citation_count: 2 });
  const repairedEvents = await page.evaluate(async () => {
    const { captureEvent } = await import('/src/lib/observability.js');
    for (const name of ['chat_retry','conversation_exported','workflow_reminder_created','compliance_profile_answered']) captureEvent(name);
    return window.workflowEvents.slice(-4).map(event => event.name);
  });
  expect(repairedEvents).toEqual(['chat_retry','conversation_exported','workflow_reminder_created','compliance_profile_answered']);
});
