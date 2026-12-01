#!/usr/bin/env bash
# Baut die App und kopiert sie in den Ordner JAILR-Prep/ des Website-Repos (Standard: ../jamieriedel-website).
# Danach im Website-Repo committen und pushen. Rechtstexte (datenschutz.html, nutzungsbedingungen.html) werden nur kopiert, wenn sie in legal/ liegen.
set -euo pipefail
cd "$(dirname "$0")/.."
SITE="${1:-../jamieriedel-website}/JAILR-Prep"
[ -d "$SITE" ] || { echo "Ordner $SITE fehlt"; exit 1; }
python3 src/build.py
cp dist/index.html dist/sw.js dist/manifest.webmanifest dist/icon-192.png dist/icon-512.png "$SITE/"
if [ -d legal ]; then cp legal/*.html "$SITE/"; fi
echo "Kopiert nach $SITE"
