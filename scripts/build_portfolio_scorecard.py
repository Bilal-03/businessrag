"""Build a descriptive portfolio scorecard from saved test/evaluation evidence."""
import json
import statistics
import xml.etree.ElementTree as ET
from datetime import UTC, datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
ARTIFACTS = ROOT / 'artifacts'


def read_json(name):
    return json.loads((ARTIFACTS / name).read_text(encoding='utf-8-sig'))


def main():
    suites = list(ET.parse(ARTIFACTS / 'backend-tests.xml').getroot().iter('testsuite'))
    model = read_json('document-workflow-evaluation.json')
    benchmark = read_json('document-workflow-benchmark.json')
    result = {
        'generated_at': datetime.now(UTC).isoformat(),
        'milestone': 'Local document-to-action portfolio implementation',
        'production_deployed': False,
        'customer_results': False,
        'backend': {key: sum(int(suite.get(key, '0')) for suite in suites) for key in ['tests','failures','errors']},
        'internal_benchmark': {},
        'initial_model_evaluation': {
            'pipeline_revision': model.get('pipeline_revision'),
            'returned_answers': sum('answer' in case for case in model['cases']),
            'automatic_screen_passes': sum(case.get('automatic_screen_pass',False) for case in model['cases']),
            'owner_semantic_reviews': model.get('semantic_reviews_completed',0),
            'blocked_model_cases': [case['id'] for case in model['cases'] if case.get('status') in {'error','blocked_by_quota'}],
            'latest_pipeline_requires_retest': model.get('current_pipeline_retest_required', True),
            'quality_gate_passed': model.get('semantic_gate_passed',False),
            'limitation': model.get('blocked_reason'),
        },
        'limitations': [
            'No customer discovery, adoption, retention, or growth claims.',
            benchmark['method'],
            'Browser auth, API, and storage checks use synthetic route fixtures; no production canary.',
            'Visual baselines are Windows Chromium; accessibility device profiles are emulated, not physical-device certification.',
        ],
    }
    for label, filename in [('functional_browser','browser-functional-tests.json'),('accessibility','browser-accessibility-tests.json'),('visual_regression','browser-visual-tests.json')]:
        stats = read_json(filename)['stats']
        result[label] = {'passed':stats['expected'],'failed':stats['unexpected'],'flaky':stats['flaky'],'skipped':stats['skipped']}
    for variant in ['before','after']:
        rows = [row for row in benchmark['runs'] if row['variant'] == variant]
        result['internal_benchmark'][variant] = {'runs':len(rows),'interactions':[row['interactions'] for row in rows],'median_automated_completion_ms':statistics.median(row['automated_completion_ms'] for row in rows),'evidence_links_retained':sum(row['evidence_link_retained'] for row in rows)}
    target = ARTIFACTS / 'portfolio-scorecard.json'
    target.write_text(json.dumps(result,indent=2),encoding='utf-8')
    print(target)


if __name__ == '__main__':
    main()
