import importlib.util
from pathlib import Path

spec = importlib.util.spec_from_file_location('product_metrics', Path(__file__).resolve().parents[2] / 'scripts/summarize_workflows.py')
metrics = importlib.util.module_from_spec(spec)
spec.loader.exec_module(metrics)


def test_duplicate_events_do_not_inflate_workflow_conversion_or_mix_demo_with_users():
    def event(name, traffic, workflow, elapsed=0):
        return {'event':name,'properties':{'traffic_type':traffic,'workflow_id':workflow,'elapsed_ms':elapsed}}
    result = metrics.summarize([
        event('analysis_started','demo','demo-1'),event('supported_answer_received','demo','demo-1',100),
        event('action_confirmed','demo','demo-1',200),event('action_confirmed','demo','demo-1',250),
        event('analysis_started','real_user','user-1'),event('supported_answer_received','real_user','user-1',500),
    ])
    assert result[0]['completion_rate'] == 1
    assert result[0]['completed_workflows'] == 1
    assert result[2]['completion_rate'] == 0
    assert result[1]['completion_rate'] is None
