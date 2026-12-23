# Document workflow release and verification

This is a local implementation milestone, not a production promotion or compliance-catalog expansion.

## User flow

- `/` or `/#home`: public positioning and entry points.
- `/#demo`: in-memory synthetic document → prepared findings → inspect evidence → edit/confirm action → reset.
- `/#workspace`: existing authenticated workspace; PDFs and business data remain owner scoped.
- `/#case-study`: portfolio explanation, limitations, and internal results.

Document understanding does not require a business profile. Confirming an action requires an existing business or a name-only profile with unknown entity/industry facts. Source Library's Analyze action selects that specific indexed document. Dates remain user selected. General chat and reviewed compliance remain available without expanding statutory coverage.

## Additive interfaces

`ChatRequest` adds optional `document_ids` (up to ten UUIDs) and `analysis_goal` (`understand` or `next_steps`). New clients explicitly select sources. Legacy document-context calls retain account/business retrieval but still check the live indexed inventory. Empty explicit selections, unavailable sources, and wrong-workspace sources fail closed. Supabase RLS and owner filters remain authoritative; retrieval also filters the selected IDs.

`ChatResponse.suggested_actions` contains `id`, `title`, `rationale`, and `citation_refs`. Structured model findings/actions require exact matching quotations and valid source numbers. References are source labels, not PDF page numbers. Private evidence never becomes official authority.

Task creation optionally accepts `source_message_id` and `source_action_id` together. The server derives evidence from the persisted answer, checks current document availability and workspace scope, and stores the references. A unique database constraint makes repeated confirmation idempotent. Retry responses include `already_exists`; they do not count as new confirmations in telemetry.

Messages use stable IDs, explicit `turn_index`, serialized upserts, and deterministic citation IDs. Navigation does not save. Existing titles and workspace assignments are preserved. Source snapshots remain historical references when documents become unavailable; they cannot support new retrieval. Deleting a conversation preserves the task/evidence snapshot and clears its unavailable message pointer.

## Rollout order

1. Back up staging and apply all migrations through `20261109160233_document_action_workflow.sql`, after 0014. It backfills ordinal positions from legacy client IDs where possible; unknown historical order can only be made deterministic, not reconstructed with certainty.
2. Run the PostgreSQL migration/RLS checks. The new trigger accepts legacy client inserts during rollout; new clients always provide ordinals.
3. Deploy the backend before the frontend. Gemini's API version is explicitly `v1beta`, with the LangChain integration pinned, to preserve system-instruction compatibility.
4. Verify with two staging owners: selection, upload → indexing, message/citation reload, action retry, business switching, and ordinary task access when the compliance catalog is unavailable.
5. Deploy the frontend and canary the public demo plus authenticated workflow. Preserve the prior deployment for rollback. Do not revert the additive database migration to roll back application code.

Production migrations, deployments, and PostHog saved-insight changes were not performed in this milestone. Existing compliance release gates still apply to compliance promotion.

## Reproduce local checks

```bash
PYTHONPATH=api pytest -q api/tests
cd web
npm ci
npm run lint
npm run build
npm run test:e2e
npm run test:e2e:accessibility
npm run test:e2e:visual
npm run demo:portfolio
```

Use the test environment variables from CI; never run test traffic against production credentials. The browser suite intercepts auth/storage/API calls using synthetic fixtures. `scripts/verify_document_migration.mjs <pglite-package-entry>` validates the complete SQL chain locally, including owner isolation, legacy inserts, and duplicate actions; `scripts/validate_migrations.sh` remains the native PostgreSQL CI check. The local PGlite check omits only the `CREATE EXTENSION pgcrypto` statement because these migrations use built-in `gen_random_uuid()`.

## Quality limits

Frontend/browser/contract checks do not certify live-model usefulness or complete compliance coverage. Gemini's daily free-tier quota prevented completion of the live boundary evaluation. The owner semantic review and 27/30 acceptance gate remain open. See the case study and evaluation rubric before using any performance claim in applications.
