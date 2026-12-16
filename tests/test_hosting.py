"""Hosted ASGI contract tests. No Vercel platform deployment is implied."""
from fastapi.testclient import TestClient
import pytest
import app as hosted
from api import main
from api.content import CASE


@pytest.fixture
def hosted_client(tmp_path, monkeypatch):
    monkeypatch.setattr(main, 'DB', str(tmp_path / 'hosted.sqlite3'))
    monkeypatch.setattr(main, 'DATABASE_URL', '')
    monkeypatch.setattr(main, 'BASE', 'https://training.example')
    monkeypatch.setattr(main, 'ALLOWED_ORIGINS', {'https://training.example'})
    public = tmp_path / 'public'
    public.mkdir()
    (public / 'index.html').write_text('<!doctype html><title>ClinicForge</title>')
    monkeypatch.setattr(hosted, 'PUBLIC', public)
    with TestClient(hosted.app, base_url='https://training.example', headers={'x-clinicforge': '1', 'origin': 'https://training.example'}) as client:
        yield client


def test_mounted_api_and_frontend_share_origin_and_secure_owner_cookie(hosted_client):
    assert hosted_client.get('/').status_code == 200
    assert 'ClinicForge' in hosted_client.get('/').text
    health = hosted_client.get('/api/health')
    assert health.status_code == 200
    cookie = health.headers.get('set-cookie', '').lower()
    assert 'secure' in cookie and 'httponly' in cookie and 'samesite=strict' in cookie
    assert 'path=/' in cookie
    assert hosted_client.get('/api/ready').json()['status'] == 'ready'
    e = hosted_client.post('/api/encounters', json={'caseId': CASE['id']}).json()
    assert hosted_client.get(f"/api/encounters/{e['id']}").json()['id'] == e['id']
    action = hosted_client.post(f"/api/encounters/{e['id']}/actions", json={'type': 'test', 'actionId': 'cbc', 'idempotencyKey': 'hosted-test', 'expectedRevision': 0})
    assert action.status_code == 200
    e = action.json()
    submit = hosted_client.post(f"/api/encounters/{e['id']}/submit", json={'diagnosisId': 'uncertain', 'rationale': 'Needs further assessment', 'planIds': ['followup'], 'idempotencyKey': 'hosted-submit', 'expectedRevision': e['revision']})
    assert submit.status_code == 200 and submit.json()['status'] == 'completed'
    assert hosted_client.get(f"/api/encounters/{e['id']}/evaluation").json()['evaluation']
    assert hosted_client.delete(f"/api/encounters/{e['id']}").status_code == 200


def test_unknown_deployment_origin_rejected(hosted_client):
    response = hosted_client.post('/api/encounters', json={'caseId': CASE['id']}, headers={'origin': 'https://unrelated.vercel.app'})
    assert response.status_code == 403
    assert response.json()['code'] == 'origin_rejected'


def test_missing_frontend_build_is_explicit(hosted_client, monkeypatch, tmp_path):
    monkeypatch.setattr(hosted, 'PUBLIC', tmp_path / 'missing')
    response = hosted_client.get('/')
    assert response.status_code == 503
    assert 'Frontend has not been built' in response.json()['detail']
