import { captureEvent } from "./observability";

export function startWorkflow(
  trafficType = import.meta.env.MODE === "e2e" ? "internal_test" : "real_user",
  goal = "understand",
) {
  const workflow = {
    id: crypto.randomUUID(),
    trafficType,
    goal,
    startedAt: Date.now(),
  };
  trackWorkflow(workflow, "analysis_started");
  return workflow;
}

export function trackWorkflow(workflow, event, properties = {}) {
  if (!workflow) return;
  captureEvent(event, {
    workflow_id: workflow.id,
    traffic_type: workflow.trafficType,
    goal: workflow.goal,
    elapsed_ms: Math.max(0, Math.round(Date.now() - workflow.startedAt)),
    ...properties,
  });
}
