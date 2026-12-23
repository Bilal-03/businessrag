# BizGuide: documents to evidence to confirmed action

## Problem and audience hypothesis

First-time Indian service-business founders may struggle to turn unfamiliar business documents into an actionable plan. BizGuide explores whether explicit source selection, visible evidence, and user-confirmed actions make that journey clearer. This is an unvalidated audience/problem hypothesis: there are no external user interviews or adoption results, and recruitment is deferred.

## Starting point and observed friction

The previous product combined business profiles, PDF ingestion, chat, statutory planning, and reviewer controls. A fresh visitor encountered sign-in before seeing a usable workflow. Signed-in users received long answers, then manually recreated tasks elsewhere. The November 9, 2026 review also found unstable saved-message ordering, delete/reinsert persistence, citation reads using conversation IDs instead of message IDs, navigation-triggered writes, and analytics events absent from the event allowlist.

## Alternatives and prioritization

Three directions were considered: a broader business assistant, a larger compliance platform, and one document-to-action workflow. The last was selected because it uses the existing foundations and makes a concrete outcome assessable without expanding regulated claims. More industries, additional agents, payments, and new model providers were deferred. Existing compliance publication and reviewer gates remain intact.

Priority order: repair history/evidence → explicit source selection → editable linked actions → isolated public demo → measurement and portfolio evidence.

## Before and after

Before: authenticate, locate a PDF, ask a question with a generic Documents toggle, read an answer, navigate to Compliance Plan, and manually recreate a task.

After: preview the synthetic workflow without authentication, select an indexed source, inspect a supporting passage, review a suggested action, edit its title/date, and confirm it. Business setup is optional until saving an action; a name-only profile leaves entity/industry facts unknown. A saved action retains its originating answer and evidence snapshot. User planning tasks remain separate from reviewed obligations.

The public demo uses Northstar Studio, a fictional agency, and a two-page synthetic client brief. Responses are prepared and explicitly labeled. Demo edits remain in memory and never create production records.

## Internal measurement results

Three alternating paired Chromium runs compared the original Git revision with the revised workflow using the same prepared answer, existing synthetic indexed document, and authenticated fixtures.

| Observation | Before | After |
| --- | ---: | ---: |
| Interactions per completed task | 8 | 8 |
| Median automated completion | 2,138 ms | 2,932 ms |
| Median automated time to prepared answer | 971 ms | 1,913 ms |
| Saved tasks retaining the originating answer/evidence link | 0/3 | 3/3 |

This benchmark establishes a functional gain in evidence continuity. It does **not** establish a speed improvement: the revised journey was slower under this automation. Timings exclude authentication, PDF ingestion, live model latency, and human reading/decision time. Three runs are descriptive engineering evidence, not a user study or causal growth result. Raw observations are in `artifacts/document-workflow-benchmark.json`.

Product metrics use anonymous workflow IDs, separate demo/internal/real-user cohorts, and distinct-workflow denominators. Instrumented capabilities are not adoption results. Reproducible analysis is provided in `scripts/summarize_workflows.py` and `docs/PRODUCT_MEASUREMENT.sql`.

## AI quality: what is established and what remains open

The curated dataset contains 10 understanding, 10 action, and 10 boundary cases, with expected findings and passages specified before model runs. The initial live Gemini run obtained 20 model responses; 18 passed strict automatic screening and two required review. Missing-answer and injection model cases could not complete after the project's free-tier daily request quota was exhausted. Eight additional boundary scenarios are exercised separately by API/browser tests, not counted as passed model answers.

The two quality cases exposed withheld findings and ambiguous source-number versus page-number selection. The pipeline now explicitly distinguishes source labels from PDF page numbers, bounds visible excerpts consistently, and instructs the model to return short exact quotes. This revision has contract coverage but still requires a fresh live semantic evaluation after quota availability returns. Automatic quote matching proves passage provenance, not semantic entailment. All owner semantic reviews remain pending. The 27/30 quality gate has **not** been achieved.

The earlier 1,000-case trust file remains a pending manifest and is never represented as passed evaluations.

## AI-assisted implementation and ownership

AI assisted code changes, test authoring, synthetic artifacts, and investigation. The user selected the target roles, document-to-action direction, and decision to defer recruitment. The implementation records evidence, tradeoffs, and failures for owner review; AI assistance is not a substitute for user discovery or professional compliance review.

## Resume use

Use BizGuide for AI product execution, evidence handling, workflow design, and measurement; Handovr for marketplace/fulfillment; and Netflix for strategy and experiment design. Describe Gemini accurately. Do not claim growth uplift, paid customers, retention, a passed 30-case evaluation, or a fully verified compliance catalog. The separate resume copy removes unsupported percentage claims rather than manufacturing replacements.
