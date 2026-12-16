from fastapi.testclient import TestClient

from api import accounts, main


def test_account_attempts_follow_login_and_logout_revokes_token(tmp_path, monkeypatch):
    monkeypatch.setattr(main, 'DB', str(tmp_path / 'accounts.sqlite3'))
    monkeypatch.setattr(main, 'DATABASE_URL', None)
    monkeypatch.setattr(accounts, '_attempts', {})
    headers = {'X-Clinicforge': '1'}
    credentials = {'username': 'trainee.demo', 'password': 'example password 456'}
    with TestClient(main.app, headers=headers) as first, TestClient(main.app, headers=headers) as second:
        assert first.post('/auth/register', json=credentials).json() == {'username': 'trainee.demo'}
        signed_in_token = first.cookies.get(accounts.COOKIE)
        response = first.post('/encounters', json={'caseId': 'fatigue-01'})
        assert response.status_code == 200
        attempt = response.json()['id']
        assert second.get(f'/encounters/{attempt}').status_code == 404
        assert first.post('/auth/logout').json() == {'username': None}
        assert first.get(f'/encounters/{attempt}').status_code == 404
        second.cookies.set(accounts.COOKIE, signed_in_token)
        assert second.get('/auth/me').json() == {'username': None}
        second.cookies.clear()
        assert second.post('/auth/login', json=credentials | {'password': 'wrong password'}).status_code == 401
        assert second.post('/auth/login', json=credentials).json() == {'username': 'trainee.demo'}
        assert second.get(f'/encounters/{attempt}').status_code == 200
