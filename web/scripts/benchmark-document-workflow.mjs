import { chromium, expect } from "@playwright/test";
import fs from "node:fs/promises";
import path from "node:path";
import { BUSINESSES, DOCUMENT, installMocks } from "../tests/e2e/fixtures.js";
import { demoActions, demoCitations } from "../src/data/serviceAgencyDemo.js";

const beforeUrl = process.argv[2] || "http://127.0.0.1:4175";
const afterUrl = process.argv[3] || "http://127.0.0.1:4173";
const browser = await chromium.launch();
const runs = [];
for (let round = 1; round <= 3; round++) {
  for (const variant of round % 2 ? ["before", "after"] : ["after", "before"]) {
    const context = await browser.newContext({
      baseURL: variant === "before" ? beforeUrl : afterUrl,
      viewport: { width: 1440, height: 1000 },
      reducedMotion: "reduce",
    });
    const page = await context.newPage();
    await installMocks(page, {
      authenticated: true,
      activeBusinessId: BUSINESSES[0].id,
      withDocument: true,
    });
    await page.route("**/api/chat/stream", async (route) => {
      const result = {
        answer:
          "The budget, launch date, and approval contact need confirmation.",
        schema_version: 2,
        answer_mode: "user_document_analysis",
        evidence_status: "partially_supported",
        grounding: "document",
        context_used: ["documents"],
        effective_date: "2026-11-09",
        citations: demoCitations.map((citation) => ({
          ...citation,
          document_id: DOCUMENT.id,
          file_name: DOCUMENT.file_name,
        })),
        suggested_actions: [demoActions[0]],
      };
      await route.fulfill({
        status: 200,
        contentType: "text/event-stream",
        headers: { "Access-Control-Allow-Origin": "*" },
        body: `event: result\ndata: ${JSON.stringify(result)}\n\nevent: done\ndata: {}\n\n`,
      });
    });
    await page.goto("/#workspace");
    await expect(
      page.getByRole("heading", { name: /Welcome back/ }),
    ).toBeVisible();
    let interactions = 0;
    const click = async (locator) => {
      interactions++;
      await locator.click();
    };
    const fill = async (locator, value) => {
      interactions++;
      await locator.fill(value);
    };
    const started = performance.now();
    await click(
      page.getByRole("button", { name: "Source Library", exact: true }),
    );
    await expect(
      page.getByText(DOCUMENT.file_name, { exact: true }),
    ).toBeVisible();
    let confirmedTask;
    if (variant === "before") {
      await click(
        page.getByRole("button", { name: "Ask BizGuide", exact: true }),
      );
      await click(page.getByRole("button", { name: "Documents", exact: true }));
    } else
      await click(
        page.getByRole("button", { name: "Analyze document", exact: true }),
      );
    await fill(
      page.getByLabel("Ask BizGuide a question"),
      "What must I confirm before kickoff?",
    );
    await click(page.getByRole("button", { name: "Send message" }));
    await expect(
      page.getByText(
        "The budget, launch date, and approval contact need confirmation.",
        { exact: true },
      ),
    ).toBeVisible();
    const answerMs = Math.round(performance.now() - started);
    if (variant === "before") {
      await expect(page.locator(".citation-list")).toContainText("launch date");
      await click(
        page.getByRole("button", { name: "Compliance Plan", exact: true }),
      );
      await fill(
        page.getByLabel("Task title", { exact: true }),
        "Confirm the missing onboarding details",
      );
      const confirmation = page.waitForResponse(
        (response) =>
          response.url().endsWith("/api/workflow/tasks") &&
          response.request().method() === "POST",
      );
      await click(page.getByRole("button", { name: "Add task", exact: true }));
      confirmedTask = await (await confirmation).json();
      await expect(
        page.getByText("Confirm the missing onboarding details", {
          exact: true,
        }),
      ).toBeVisible();
    } else {
      await click(
        page.getByText("Inspect supporting passage", { exact: true }).last(),
      );
      await click(
        page.getByRole("button", { name: "Review & save", exact: true }),
      );
      await fill(
        page.getByLabel("Action title", { exact: true }),
        "Confirm the missing onboarding details",
      );
      const confirmation = page.waitForResponse(
        (response) =>
          response.url().endsWith("/api/workflow/tasks") &&
          response.request().method() === "POST",
      );
      await click(
        page.getByRole("button", {
          name: "Confirm & save action",
          exact: true,
        }),
      );
      confirmedTask = await (await confirmation).json();
      await expect(page.getByText("Saved", { exact: true })).toBeVisible();
    }
    const result = {
      variant,
      round,
      interactions,
      automated_supported_answer_ms: answerMs,
      automated_completion_ms: Math.round(performance.now() - started),
      evidence_link_retained: Boolean(
        confirmedTask.source_message_id && confirmedTask.evidence_refs?.length,
      ),
    };
    runs.push(result);
    console.log(JSON.stringify(result));
    await context.close();
  }
}
await browser.close();
const output = path.resolve("../artifacts/document-workflow-benchmark.json");
await fs.mkdir(path.dirname(output), { recursive: true });
await fs.writeFile(
  output,
  JSON.stringify(
    {
      method:
        "Three alternating paired automated Chromium runs. Same prepared synthetic answer, existing indexed PDF and authenticated fixture. Timing excludes login, PDF ingestion, live AI latency, and human reading/decision time. Not a user study or causal growth result.",
      runs,
    },
    null,
    2,
  ),
);
