#!/usr/bin/env bash
# Render the frozen canonical SVGs; don't regenerate or redraw geometry.
set -euo pipefail
cd "$(dirname "$0")/../.."
mkdir -p docs/brand/exports
render(){ inkscape "branding/assets/$1.svg" --export-type=png --export-width="$2" --export-filename="docs/brand/exports/$1-$2.png" >/dev/null; }
for mark in mark-forest mark-ink mark-reverse; do render "$mark" 512; done
for wordmark in wordmark-ar-forest wordmark-en-forest; do render "$wordmark" 1200; done
render app-icon 512
render favicon 16
render favicon 32
render adaptive-foreground 432
render adaptive-background 432
render adaptive-monochrome 432
render store-feature-graphic 1024
