#!/bin/sh
# Copies frozen contract data the app needs at runtime into app assets (offline, no fetch at runtime).
# Usage: scripts/sync-contracts.sh /path/to/contracts [/path/to/tokens.v1.1.0.json]
set -e
C="$1"; T="${2:-$C/tokens.json}"
A="$(dirname "$0")/../app/src/main/assets"
mkdir -p "$A/contract/i18n"
cp "$T" "$A/contract/tokens.json"
cp "$C/locales.json" "$A/contract/locales.json"
cp "$C"/i18n/*.json "$A/contract/i18n/"
echo synced
