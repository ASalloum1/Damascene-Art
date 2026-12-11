#!/usr/bin/env bash
# Pairs the shots from capture-home.e2e.ts: reference left, app right, JPEG.
# Usage: compose.sh <raw dir> <out dir>
set -euo pipefail
raw=$1; out=$2
mkdir -p "$out"
for ref in "$raw"/*-ref.png; do
  name=$(basename "$ref" -ref.png)
  app="$raw/$name-app.png"
  [ -f "$app" ] || continue
  # Phone shots are tall; cap the height so a pair stays readable.
  magick \( "$ref" -resize 'x6000>' -background '#888' -gravity east -splice 12x0 \) \
    \( "$app" -resize 'x6000>' \) -background '#888' -gravity north +append \
    -resize '2000x>' -quality 60 "$out/$name.jpg"
done
# App-only states (error and loading have no reference; empty pairs above with the prototype's).
for app in "$raw"/*-app.png; do
  name=$(basename "$app" -app.png)
  [ -f "$raw/$name-ref.png" ] && continue
  magick "$app" -resize '1000x>' -quality 60 "$out/$name-app-only.jpg"
done
