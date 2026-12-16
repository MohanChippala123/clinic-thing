"""Opt-in real Postgres tests; skip unless an isolated test URL is supplied.

Set CLINICFORGE_TEST_DATABASE_URL through the environment/secrets interface.
The tests create/delete only their own synthetic training records in clinicforge.
Do not use a real patient database. Run with --tb=short to limit driver details.
"""
import os
from concurrent.futures import ThreadPoolExecutor
from threading import Barrier
import pytest
from fastapi.testclient import TestClient
from api import main
from api.content import CASE

URL = os.getenv('CLINICFORGE_TEST_DATABASE_URL')
pytestmark = pytest.mark.skipif(not URL, reason='No isolated PostgreSQL test URL supplied; driver contract tests are separate.')


@pytest.fixture
def pg_client(monkeypatch):
    monkeypatch.setattr(main, 'DATABASE_URL', URL)
    # First validate driver connectivity without exposing URL or connection errors.
    try:
        with main.connect() as db:
            db.execute('SELECT 1').fetchone()
    except Exception:
        pytest.fail('Isolated Postgres database could not be reached or initialized.', pytrace=False)
    with TestClient(main.app, headers={'x-clinicforge': '1'}) as client:
        yield client
        session = client.cookies.get('clinicforge_session')
    if session:
        with main.connect() as db:
            db.execute('BEGIN IMMEDIATE')
            db.execute('DELETE FROM encounters WHERE owner=?', (session,))
            db.execute('DELETE FROM sessions WHERE id=?', (session,))


def test_real_postgres_persisted_encounter_and_evaluation(pg_client):
    e = pg_client.post('/encounters', json={'caseId': CASE['id']}).json()
    result = pg_client.post(f"/encounters/{e['id']}/actions", json={'type': 'test', 'actionId': 'cbc', 'idempotencyKey': 'pg-cbc', 'expectedRevision': 0})
    assert result.status_code == 200
    e = result.json()
    result = pg_client.post(f"/encounters/{e['id']}/submit", json={'diagnosisId': 'uncertain', 'rationale': 'Further assessment needed.', 'planIds': ['followup'], 'idempotencyKey': 'pg-submit', 'expectedRevision': e['revision']})
    assert result.status_code == 200
    completed = result.json()
    assert completed['status'] == 'completed'
    assert pg_client.get(f"/encounters/{e['id']}").json() == completed
    assert pg_client.get('/encounters').json()[0]['id'] == e['id']
    assert pg_client.get(f"/encounters/{e['id']}/evaluation").json()['evaluation'] == completed['evaluation']
    assert pg_client.delete(f"/encounters/{e['id']}").status_code == 200
    assert pg_client.get(f"/encounters/{e['id']}").status_code == 404


def test_real_postgres_advisory_lock_serializes_competing_commands(pg_client):
    e = pg_client.post('/encounters', json={'caseId': CASE['id']}).json()
    cookie = pg_client.cookies.get('clinicforge_session')
    barrier = Barrier(2)
    def order(action):
        with TestClient(main.app, headers={'x-clinicforge': '1', 'cookie': f'clinicforge_session={cookie}'}) as client:
            barrier.wait(timeout=10)
            return client.post(f"/encounters/{e['id']}/actions", json={'type': 'test', 'actionId': action, 'idempotencyKey': action, 'expectedRevision': 0})
    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(order, ['cbc', 'ferritin']))
    assert sorted(r.status_code for r in results) == [200, 409]
    saved = pg_client.get(f"/encounters/{e['id']}").json()
    assert saved['revision'] == 1
    assert len([v for v in saved['events'] if v['type'] == 'test_requested']) == 1
