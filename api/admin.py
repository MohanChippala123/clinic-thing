"""PIN-protected, read-only operational page for the training simulator."""
import hashlib
import hmac
import os
import secrets
import time
from collections import deque
from html import escape
from threading import Lock
from urllib.parse import parse_qs

from fastapi import APIRouter, Request
from fastapi.responses import HTMLResponse, RedirectResponse

from .main import ALLOWED_ORIGINS, BASE

router = APIRouter()
COOKIE = 'clinicforge_admin'
SESSION_SECONDS = 1800
failures: deque[float] = deque()
lock = Lock()

def config():
    return os.getenv('CLINICFORGE_ADMIN_PIN', ''), os.getenv('CLINICFORGE_ADMIN_SECRET', '')

def signature(secret: str, value: str) -> str:
    return hmac.new(secret.encode(), value.encode(), hashlib.sha256).hexdigest()

def session_valid(request: Request, pin: str, secret: str) -> bool:
    token = request.cookies.get(COOKIE, '')
    if not pin or not secret or len(token) > 160:
        return False
    expiry, _, rest = token.partition('.')
    nonce, _, proof = rest.partition('.')
    if not expiry.isascii() or not expiry.isdigit() or not nonce:
        return False
    return int(expiry) > time.time() and hmac.compare_digest(
        proof.encode(), signature(secret, f'{expiry}.{nonce}.{pin}').encode()
    )

def page(message: str = '', unlocked: bool = False, status: int = 200):
    body = (
        '<h1>Simulator status</h1><dl><dt>Mode</dt><dd>Synthetic training</dd>'
        '<dt>Interface</dt><dd>Walkable clinic</dd></dl>'
        '<form method="post" action="/admin/logout"><button>Lock admin</button></form>'
        if unlocked else
        '<h1>Admin access</h1><form method="post" action="/admin">'
        '<label for="pin">Admin PIN</label>'
        '<input id="pin" name="pin" type="password" inputmode="numeric" autocomplete="off" required maxlength="32">'
        '<button>Unlock</button></form>'
    )
    notice = f'<p role="alert">{escape(message)}</p>' if message else ''
    return HTMLResponse(
        f'''<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>ClinicForge Admin</title>
<style>
body{{margin:0;background:#eff5f6;color:#14283b;font:16px system-ui}}
main{{max-width:28rem;margin:12vh auto;padding:2rem;background:#fff;border:1px solid #d7e2e8;border-radius:14px}}
h1{{margin:.65rem 0 1.25rem}} a{{color:#087565;font-weight:650}} label,dt{{display:block;font-weight:650}}
input{{box-sizing:border-box;width:100%;padding:.7rem;margin:.4rem 0 1rem;border:1px solid #a5b9c5;border-radius:6px;font:inherit}}
button{{background:#087565;color:#fff;border:0;border-radius:7px;padding:.68rem 1rem;font:650 1rem system-ui}}
dd{{margin:.25rem 0 .7rem}} [role=alert]{{color:#9a3429}}
@media(max-width:520px){{main{{margin:2rem 1rem;padding:1.25rem}}}}
</style><main><a href="/">ClinicForge</a>{notice}{body}</main></html>''',
        status_code=status,
        headers={'Cache-Control': 'no-store', 'X-Frame-Options': 'DENY',
                 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'"},
    )

@router.get('/admin', include_in_schema=False)
def admin_page(request: Request):
    pin, secret = config()
    if not pin or not secret:
        return page('Admin access is unavailable.', status=503)
    return page(unlocked=session_valid(request, pin, secret))

@router.post('/admin', include_in_schema=False)
async def unlock(request: Request):
    pin, secret = config()
    if not pin or not secret:
        return page('Admin access is unavailable.', status=503)
    if request.headers.get('origin') not in ALLOWED_ORIGINS:
        return page('Open the admin page and try again.', status=403)
    raw = bytearray()
    async for chunk in request.stream():
        raw.extend(chunk)
        if len(raw) > 1024:
            return page('Invalid request.', status=413)
    value = parse_qs(raw.decode('utf-8', errors='replace')).get('pin', [''])[0]
    now = time.monotonic()
    with lock:
        while failures and now - failures[0] >= 300:
            failures.popleft()
        if len(failures) >= 5:
            return page('Too many attempts. Try again in five minutes.', status=429)
        if not hmac.compare_digest(value.encode(), pin.encode()):
            failures.append(now)
            return page('Incorrect PIN.', status=401)

    token = f'{int(time.time()) + SESSION_SECONDS}.{secrets.token_urlsafe(18)}'
    response = RedirectResponse('/admin', status_code=303, headers={'Cache-Control': 'no-store'})
    response.set_cookie(COOKIE, f'{token}.{signature(secret, f"{token}.{pin}")}',
                        max_age=SESSION_SECONDS, path='/admin', secure=BASE.startswith('https://'),
                        httponly=True, samesite='strict')
    return response

@router.post('/admin/logout', include_in_schema=False)
def lock_admin(request: Request):
    if request.headers.get('origin') not in ALLOWED_ORIGINS:
        return page('Open the admin page and try again.', status=403)
    response = RedirectResponse('/admin', status_code=303, headers={'Cache-Control': 'no-store'})
    response.delete_cookie(COOKIE, path='/admin', secure=BASE.startswith('https://'), httponly=True, samesite='strict')
    return response
