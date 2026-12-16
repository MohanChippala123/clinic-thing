"""Start the private inference process and serve the Railway web application."""
import os
import signal
import subprocess
import sys
import time
from urllib.error import URLError
from urllib.request import urlopen

address = 'http://127.0.0.1:8081'
model = None
app = None

def stop(signum, frame):
    raise SystemExit(128 + signum)

signal.signal(signal.SIGTERM, stop)
signal.signal(signal.SIGINT, stop)
try:
    environment = os.environ.copy()
    if not environment.get('GROQ_API_KEY') and environment.get('CLINICFORGE_ENABLE_MODEL_ROUTER') == '1':
        model = subprocess.Popen([
            '/opt/llama/llama-server', '-m', '/opt/models/patient.gguf', '-c', '2048',
            '-t', '2', '--parallel', '1', '--host', '127.0.0.1', '--port', '8081',
            '--no-webui', '--no-slots', '--log-disable', '--alias', 'clinicforge-patient-router',
        ])
        for _ in range(100):
            if model.poll() is not None:
                raise RuntimeError('Local patient model stopped before startup.')
            try:
                with urlopen(address + '/health', timeout=1) as response:
                    if response.status == 200:
                        break
            except (URLError, TimeoutError):
                time.sleep(.5)
        else:
            raise RuntimeError('Local patient model did not become ready.')
        environment['CLINICFORGE_LOCAL_MODEL_URL'] = address
    app = subprocess.Popen([
        sys.executable, '-m', 'uvicorn', 'railway_app:app', '--host', '0.0.0.0',
        '--port', os.getenv('PORT', '8000'),
    ], env=environment)
    sys.exit(app.wait())
finally:
    for process in (app, model):
        if process is not None and process.poll() is None:
            process.terminate()
    for process in (app, model):
        if process is not None:
            try:
                process.wait(timeout=4)
            except subprocess.TimeoutExpired:
                process.kill()
