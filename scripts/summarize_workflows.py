"""Summarize a PostHog JSON/JSONL event export without retaining private payloads."""
import argparse
import json
from collections import defaultdict
from pathlib import Path
from statistics import median


def summarize(events):
    flows = defaultdict(lambda: defaultdict(list))
    for event in events:
        properties = event.get('properties') or {}
        if isinstance(properties, str): properties = json.loads(properties)
        workflow_id = properties.get('workflow_id')
        traffic = properties.get('traffic_type')
        if not workflow_id or traffic not in {'demo', 'internal_test', 'real_user'}: continue
        flows[(traffic, workflow_id)][event.get('event', event.get('name'))].append(properties.get('elapsed_ms'))
    output = []
    for traffic in ['demo', 'internal_test', 'real_user']:
        started = [events for (kind, _), events in flows.items() if kind == traffic and 'analysis_started' in events]
        supported = [events for events in started if 'supported_answer_received' in events]
        completed = [events for events in started if 'action_confirmed' in events]
        latencies = [min(value for value in events['supported_answer_received'] if isinstance(value, (float,int))) for events in supported if any(isinstance(value,(float,int)) for value in events['supported_answer_received'])]
        output.append({'traffic_type': traffic, 'started_workflows':len(started), 'supported_workflows':len(supported), 'completed_workflows':len(completed), 'completion_rate':len(completed)/len(started) if started else None, 'supported_answer_median_ms':median(latencies) if latencies else None, 'evidence_inspection_rate':sum('evidence_opened' in events for events in supported)/len(supported) if supported else None, 'action_conversion_rate':sum('action_confirmed' in events for events in supported)/len(supported) if supported else None, 'failed_action_save_events':sum(len(events.get('action_save_failed',[])) for events in started)})
    return output


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('input')
    parser.add_argument('--output')
    args = parser.parse_args()
    text = Path(args.input).read_text(encoding='utf-8')
    events = json.loads(text) if text.lstrip().startswith('[') else [json.loads(line) for line in text.splitlines() if line.strip()]
    result = json.dumps({'measurement':'workflow-level descriptive metrics', 'cohorts':summarize(events)}, indent=2)
    if args.output: Path(args.output).write_text(result,encoding='utf-8')
    else: print(result)

if __name__ == '__main__': main()
