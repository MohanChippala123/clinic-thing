"""Local username/password authentication for the walkable edition."""
import hashlib
import hmac
import re
import secrets
import time
from threading import Lock

from fastapi import HTTPException, Request, Response
from pydantic import BaseModel, Field

COOKIE = 'clinicforge_account'
LIFETIME = 7 * 24 * 60 * 60
WINDOW = 60
_attempts: dict[str, tuple[float, int]] = {}
_attempt_lock = Lock()

class Credentials(BaseModel):
    username: str = Field(min_length=3, max_length=32)
    password: str = Field(min_length=8, max_length=128)

def limit(request: Request) -> None:
    now = time.monotonic()
    key = request.client.host if request.client else 'local'
    with _attempt_lock:
        for expired in [ip for ip, (start, _) in _attempts.items() if now - start >= WINDOW]:
            del _attempts[expired]
        start, count = _attempts.get(key, (now, 0))
        if count >= 12 or (key not in _attempts and len(_attempts) >= 4096):
            raise HTTPException(429, 'Too many sign-in attempts. Try again in a minute.')
        _attempts[key] = (start, count + 1)

def username_for(credentials: Credentials) -> str:
    username = credentials.username.strip().lower()
    if not re.fullmatch(r'[a-z0-9_.-]{3,32}', username):
        raise HTTPException(422, 'Use 3–32 letters, digits, dots, hyphens or underscores.')
    return username

def digest(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()

def password_hash(password: str, salt: str) -> str:
    key = hashlib.scrypt(password.encode(), salt=bytes.fromhex(salt), n=32768, r=8, p=1, maxmem=64*1024*1024)
    return key.hex()

def sign_in(db, response: Response, username: str, secure: bool) -> dict:
    token = secrets.token_urlsafe(32)
    now = int(time.time())
    db.execute('DELETE FROM account_logins WHERE expires_at<=?', (now,))
    db.execute('INSERT INTO account_logins VALUES (?,?,?)', (digest(token), username, now + LIFETIME))
    response.set_cookie(COOKIE, token, max_age=LIFETIME, httponly=True, secure=secure, samesite='strict')
    return {'username': username}

def account_for(db, token: str | None):
    if not token or len(token) > 128:
        return None
    return db.execute(
        'SELECT accounts.username, accounts.owner FROM accounts JOIN account_logins '
        'ON accounts.username=account_logins.username WHERE token_hash=? AND expires_at>?',
        (digest(token), int(time.time())),
    ).fetchone()
