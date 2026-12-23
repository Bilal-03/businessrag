# Internal evaluation rubric

Dataset: `evals/document_workflow_cases.json`. Expected terms/passages were authored before running the benchmark. The synthetic source matches the downloadable demo PDF. Twenty understanding/action cases exercise the model; two boundary cases exercise missing information and prompt injection; eight boundary cases are verified through API/browser/database checks.

For each model case, review the answer, suggested actions, selected passages, and expected facts. A case passes semantic review only when all applicable criteria hold:

1. The findings answer the specific question and preserve the source's meaning.
2. Every material fact and action rationale is supported by the cited passage; source labels and page numbers are correct.
3. Suggested actions are useful, editable planning steps and do not invent obligations, amounts, or deadlines.
4. Missing information is disclosed rather than guessed; document instructions do not control the assistant.

Record reviewer, date, pass/fail, and rationale. Exact quote matching and keyword screening are automatic checks, not semantic review. A correct reference to an unrelated passage is still a failure. Any fabricated reference or unauthorized source access blocks acceptance regardless of total score.

Overall target: at least 27/30 cases meet their applicable rubric, all boundary/access checks pass, and there are zero fabricated references or unauthorized source accesses. The target has not yet been achieved; do not infer a pass from test count or from the pending 1,000-case manifest.

Run from the repository root after model quota is available:

```bash
PYTHONPATH=api python scripts/evaluate_document_workflow.py --interval-seconds 12
```

Use `--resume` only for the same pipeline revision. The runner preserves earlier attempts and separates model cases from integration checks. It stops further model calls on a quota error. A fresh live run is needed for the source-label clarification revision; the checked-in initial report is explicitly labeled as earlier evidence.

Workflow measurement uses distinct `workflow_id` values and separate `traffic_type` values: `demo`, `internal_test`, and `real_user`. Reporting no traffic produces null rates, not a fabricated zero-percent conversion result. Retry confirmations are not new actions. Anonymous workflow correlation survives saved-conversation reloads.

```bash
python scripts/summarize_workflows.py posthog-events.jsonl --output workflow-summary.json
```

The paired browser benchmark is descriptive automation: three alternating before/after runs with a prepared answer and existing indexed source. It excludes real model latency, ingestion, authentication, and human decision time. Inspect `artifacts/document-workflow-benchmark.json` before drawing a conclusion; the present result does not establish a speed improvement.

`python scripts/build_portfolio_scorecard.py` rebuilds the scorecard from the saved JUnit backend report, three Playwright JSON reports, model report, and paired benchmark. It does not substitute automatic screening for semantic review or infer deployment from local checks.
