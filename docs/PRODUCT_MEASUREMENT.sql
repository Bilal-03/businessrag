-- PostHog HogQL. All denominators use distinct started workflows, not event count.
-- Keep traffic_type in the grouping; never combine demo/internal and real users.
with workflows as (
  select properties.traffic_type as traffic_type,
    properties.workflow_id as workflow_id,
    countIf(event = 'analysis_started') > 0 as started,
    countIf(event = 'supported_answer_received') > 0 as supported,
    countIf(event = 'evidence_opened') > 0 as inspected,
    countIf(event = 'action_confirmed') > 0 as completed,
    minIf(toFloat(properties.elapsed_ms), event = 'supported_answer_received') as first_supported_ms,
    countIf(event = 'action_save_failed') as save_failures
  from events
  where properties.workflow_id is not null
    and properties.traffic_type in ('demo', 'internal_test', 'real_user')
  group by traffic_type, workflow_id
)
select traffic_type,
  countIf(started) as started_workflows,
  countIf(started and completed) / nullIf(countIf(started), 0) as workflow_completion,
  countIf(started and supported and inspected) / nullIf(countIf(started and supported), 0) as evidence_inspection,
  countIf(started and supported and completed) / nullIf(countIf(started and supported), 0) as action_conversion,
  medianIf(first_supported_ms, started and supported) as median_first_supported_ms,
  sum(save_failures) as failed_action_saves
from workflows group by traffic_type;
