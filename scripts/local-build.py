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
    gradle = pathlib.Path.home() / 'dl/gradle-7.5/bin/gradle'
    raise SystemExit(subprocess.call([str(gradle), *sys.argv[1:]], cwd=ROOT / 'android'))
