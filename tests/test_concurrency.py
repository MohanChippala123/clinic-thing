"""Real SQLite HTTP concurrency checks; these do not exercise Postgres."""
from concurrent.futures import ThreadPoolExecutor
from threading import Barrier

from fastapi.testclient import TestClient
import pytest
from api import main
from api.content import CASE


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.setattr(main, 'DB', str(tmp_path / 'concurrency.sqlite3'))
    if hasattr(main, 'DATABASE_URL'):
        monkeypatch.setattr(main, 'DATABASE_URL', '')
    with TestClient(main.app, headers={'x-clinicforge': '1'}) as client:
        yield client


def concurrent_posts(client, path, bodies):
    cookie = client.cookies.get('clinicforge_session')
    barrier = Barrier(len(bodies))
    def post(body):
        with TestClient(main.app, headers={'x-clinicforge': '1', 'cookie': f'clinicforge_session={cookie}'}) as worker:
            barrier.wait(timeout=5)
            return worker.post(path, json=body)
    with ThreadPoolExecutor(max_workers=len(bodies)) as pool:
        return list(pool.map(post, bodies))


def test_simultaneous_commands_serialize_and_one_stale_revision_conflicts(client):
    e = client.post('/encounters', json={'caseId': CASE['id']}).json()
    bodies = [{'type': 'test', 'actionId': action, 'idempotencyKey': action, 'expectedRevision': 0} for action in ('cbc', 'ferritin')]
    responses = concurrent_posts(client, f"/encounters/{e['id']}/actions", bodies)
    assert sorted(r.status_code for r in responses) == [200, 409]
    saved = client.get(f"/encounters/{e['id']}").json()
    assert saved['revision'] == 1
    assert len([v for v in saved['events'] if v['type'] == 'test_requested']) == 1
    assert len([v for v in saved['events'] if v['type'] == 'test_resulted']) == 1


def test_simultaneous_duplicate_submission_evaluates_once(client):
    e = client.post('/encounters', json={'caseId': CASE['id']}).json()
    body = {'diagnosisId': 'uncertain', 'rationale': 'More assessment needed.', 'planIds': ['followup'], 'idempotencyKey': 'same-submit', 'expectedRevision': 0}
    responses = concurrent_posts(client, f"/encounters/{e['id']}/submit", [body, body])
    assert [r.status_code for r in responses] == [200, 200]
    assert responses[0].json() == responses[1].json()
    saved = client.get(f"/encounters/{e['id']}").json()
    assert len([v for v in saved['events'] if v['type'] == 'evaluation_completed']) == 1
    assert len([v for v in saved['events'] if v['type'] == 'encounter_submitted']) == 1
