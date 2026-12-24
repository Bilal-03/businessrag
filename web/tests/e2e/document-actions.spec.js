import { test, expect } from "@playwright/test";
import { BUSINESSES, openAuthenticatedApp, openAuthenticatedChat } from "./fixtures";

test('analyzes a newly uploaded business document in its original workspace', async ({ page }) => {
  await openAuthenticatedApp(page,{activeBusinessId:BUSINESSES[0].id});
  await page.getByRole('button',{name:'Source Library',exact:true}).click();
  await page.locator('input[type="file"]').setInputFiles({name:'onboarding.pdf',mimeType:'application/pdf',buffer:Buffer.from('%PDF-1.4\nSynthetic upload fixture')});
  await expect(page.getByText('Upload complete.',{exact:true})).toBeVisible();
  await page.locator('.upload-history-item').filter({hasText:'uploaded-guide.pdf'}).getByRole('button',{name:'Analyze document'}).click();
  const sent=page.waitForRequest(request => request.url().endsWith('/api/chat/stream'));
  await page.getByRole('button',{name:'Send message'}).click();
  expect((await sent).postDataJSON()).toMatchObject({business_id:BUSINESSES[0].id,use_document_context:true});
  await expect(page.getByText('Grounded answer from your document.',{exact:true})).toBeVisible();
});

test('a response finishing after navigation stays in its originating conversation', async ({ page }) => {
  await openAuthenticatedChat(page);
  let release;
  const pending = new Promise(resolve => { release = resolve; });
  await page.route('**/api/chat/stream', async route => {
    await pending;
    await route.fulfill({status:200,contentType:'text/event-stream',headers:{'Access-Control-Allow-Origin':'*'},body:'event: result\ndata: {"answer":"Original request completed.","citations":[],"grounding":"general","evidence_status":"general_guidance"}\n\nevent: done\ndata: {}\n\n'});
  });
  await page.getByLabel('Ask BizGuide a question').fill('Keep this response in the original conversation');
  const sent = page.waitForRequest(request => request.url().endsWith('/api/chat/stream'));
  await page.getByRole('button',{name:'Send message'}).click();
  await sent;
  await page.getByRole('button',{name:'New question',exact:true}).first().click();
  release();
  await expect(page.getByRole('button',{name:/Open conversation Keep this response/})).toBeVisible();
  await expect(page.getByText('Original request completed.',{exact:true})).toHaveCount(0);
  await page.getByRole('button',{name:/Open conversation Keep this response/}).click();
  await expect(page.getByText('Original request completed.',{exact:true})).toBeVisible();
});

async function analyze(page) {
  await openAuthenticatedChat(page, { chatMode: "actions" });
  const contextTrigger = page.locator(".mobile-context-trigger");
  if (await contextTrigger.isVisible()) {
    await contextTrigger.click();
  }
  await page.getByRole("button", { name: "Documents", exact: true }).click();
  await page.getByRole("checkbox", { name: /employee-handbook.pdf/ }).check();
  const closeContext = page.getByRole("button", { name: "Close context options" });
  if (await closeContext.isVisible()) {
    await closeContext.click();
  }
  await page
    .getByLabel("Ask BizGuide a question")
    .fill("What needs confirming before kickoff?");
  await page.getByRole("button", { name: "Send message" }).click();
  await expect(
    page.getByText("Grounded answer from your document."),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Review & save", exact: true }),
  ).toBeVisible();
}

test('mobile source selection collapses after analysis so the answer and action stay usable', async ({ page }) => {
  await page.setViewportSize({width:393,height:852});
  await analyze(page);
  await expect(page.locator('.mobile-context-popover')).toHaveCount(0);
  await expect(page.locator('.document-context-panel')).toHaveCount(0);
  const chat = await page.locator('.chat-container').boundingBox();
  expect(chat.height).toBeGreaterThan(200);
  await page.getByRole('button',{name:'Review & save',exact:true}).click();
  await page.getByLabel('Action title').fill('Confirm the approval contact');
  await page.getByRole('button',{name:'Confirm & save action',exact:true}).click();
  await expect(page.getByText('Saved',{exact:true})).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test("preserves message identity, order, citations, and title through navigation and reload", async ({
  page,
}) => {
  const writes = [];
  const deletes = [];
  page.on("request", (request) => {
    if (
      request.url().includes("/rest/v1/messages") &&
      request.method() === "POST"
    )
      writes.push(request.postDataJSON());
    if (
      request.url().includes("/rest/v1/messages") &&
      request.method() === "DELETE"
    )
      deletes.push(request.url());
  });
  await analyze(page);
  await expect.poll(() => writes.length).toBeGreaterThan(0);
  const originalIds = writes[0].map((message) => message.id);
  expect(writes[0].map((message) => message.turn_index)).toEqual([0, 1]);
  await page
    .getByRole("button", { name: "Conversation History", exact: true })
    .click();
  await page
    .getByRole("button", { name: /Open conversation What needs confirming/ })
    .click();
  expect(writes).toHaveLength(1);
  expect(deletes).toHaveLength(0);
  await page.reload();
  await page
    .getByRole("button", { name: /Open conversation What needs confirming/ })
    .click();
  await expect(page.locator(".message-bubble").first()).toContainText(
    "What needs confirming",
  );
  await expect(page.locator(".message-bubble").nth(1)).toContainText(
    "Grounded answer",
  );
  await page.locator(".citation-drawer-summary").click();
  await expect(page.locator(".citation-list")).toContainText(
    "employee-handbook.pdf",
  );
  await page
    .getByRole("button", { name: "Review & save", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Confirm & save action", exact: true })
    .click();
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  expect(writes.at(-1).map((message) => message.id)).toEqual(originalIds);
});

test("keeps edits and the answer after an action save failure, then saves evidence-linked action", async ({
  page,
}) => {
  await analyze(page);
  let attempts = 0;
  await page.route("**/api/workflow/tasks", async (route) => {
    if (route.request().method() === "POST" && attempts++ === 0)
      return route.fulfill({
        status: 503,
        contentType: "application/json",
        body: JSON.stringify({
          detail: "Temporary save failure. Retry your action.",
        }),
      });
    await route.fallback();
  });
  await page
    .getByRole("button", { name: "Review & save", exact: true })
    .click();
  const actionCardBox = await page.locator(".action-suggestions .action-card").first().boundingBox();
  const actionTitleBox = await page.getByLabel("Action title").boundingBox();
  const sidebarLogoBox = await page.locator(".sidebar-logo .brand-logo-image").boundingBox();
  const composerBox = await page.locator(".chat-input-wrapper").boundingBox();
  const sendButtonBox = await page.getByRole("button", { name: "Send message" }).boundingBox();
  expect(actionCardBox.width).toBeGreaterThan(320);
  expect(actionTitleBox.width).toBeGreaterThan(240);
  expect(sidebarLogoBox.width).toBeGreaterThan(100);
  expect(sendButtonBox.y).toBeGreaterThanOrEqual(composerBox.y);
  expect(sendButtonBox.y + sendButtonBox.height).toBeLessThanOrEqual(composerBox.y + composerBox.height + 1);
  await page
    .getByLabel("Action title")
    .fill("Ask the client for the approval contact");
  await page
    .getByRole("button", { name: "Confirm & save action", exact: true })
    .click();
  await expect(page.getByRole("alert")).toContainText("Temporary save failure");
  await expect(page.getByLabel("Action title")).toHaveValue(
    "Ask the client for the approval contact",
  );
  await expect(
    page.getByText("Grounded answer from your document."),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Confirm & save action", exact: true })
    .click();
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  await page
    .getByRole("button", { name: "View saved action", exact: true })
    .click();
  await expect(
    page.getByText("Document-based action · user confirmed"),
  ).toBeVisible();
  await page.reload();
  await page.getByRole("button", { name: "Action Plan", exact: true }).click();
  await expect(
    page.getByText("Document-based action · user confirmed"),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Open original answer", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Open original answer", exact: true })
    .click();
  await expect(
    page.getByText("Grounded answer from your document."),
  ).toBeVisible();
});

test("does not send a document question without an explicit selection", async ({
  page,
}) => {
  await openAuthenticatedChat(page);
  const requests = [];
  page.on("request", (request) => {
    if (request.url().endsWith("/api/chat/stream"))
      requests.push(request.url());
  });
  await page.getByRole("button", { name: "Documents", exact: true }).click();
  await page.getByLabel("Ask BizGuide a question").fill("Summarize the file");
  await page.getByRole("button", { name: "Send message" }).click();
  await expect(
    page.getByText(
      "Select an indexed source before asking a document question.",
    ),
  ).toBeVisible();
  expect(requests).toHaveLength(0);
});
