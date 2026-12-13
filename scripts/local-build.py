#!/usr/bin/env python3
"""Validate local Firebase client configuration before invoking Gradle. Never prints keys."""
import json
import pathlib
import subprocess
import sys

ROOT = pathlib.Path(__file__).resolve().parents[1]
CONFIG = ROOT / 'android/app/google-services.json'

def fail(message):
    print('Build preflight refused: ' + message, file=sys.stderr)
    raise SystemExit(1)

if not CONFIG.is_file():
    fail('download google-services.json for rafeeq-cv / app.cvbuilder.local into android/app; do not commit it')
try:
    data = json.loads(CONFIG.read_text())
except (OSError, ValueError):
    fail('Firebase configuration is unreadable or not valid JSON')
info = data.get('project_info', {})
if info.get('project_id') != 'rafeeq-cv' or str(info.get('project_number')) != '32466981374':
    fail('Firebase project does not match rafeeq-cv')
clients = [c for c in data.get('client', []) if c.get('client_info', {}).get('android_client_info', {}).get('package_name') == 'app.cvbuilder.local']
if len(clients) != 1:
    fail('expected exactly one Android client for app.cvbuilder.local')
web = [c for c in clients[0].get('oauth_client', []) if c.get('client_type') == 3]
if not any(c.get('client_id') == '32466981374-g18cen3540d1hd47m036bgoqcqp75avf.apps.googleusercontent.com' for c in web):
    fail('expected web token audience is missing')
if subprocess.run(['git', 'check-ignore', '-q', str(CONFIG)], cwd=ROOT).returncode:
    fail('Firebase configuration must remain ignored')
print('Build preflight passed: Firebase project, Android package and web audience match; config remains ignored.')
if len(sys.argv) > 1:
    # Gradle is not vendored in this repo and there is no wrapper, so the binary has to come from the machine. The order
    # is: $GRADLE, then PATH, then the paths earlier lanes used. The resolution is printed, so a build log says which
    # Gradle ran instead of leaving it to be guessed.
    import os
    import shutil
    candidates = [os.environ.get('GRADLE'), shutil.which('gradle'),
                  str(pathlib.Path.home() / 'dl/gradle-7.6.4/bin/gradle'), str(pathlib.Path.home() / 'dl/gradle-7.5/bin/gradle')]
    gradle = next((c for c in candidates if c and pathlib.Path(c).exists()), None)
    if not gradle:
        fail('no gradle found: set GRADLE=/path/to/gradle (7.6.4 is what the recorded build used), or put it on PATH')
    print(f'Using gradle: {gradle}')
    raise SystemExit(subprocess.call([gradle, *sys.argv[1:]], cwd=ROOT / 'android'))
