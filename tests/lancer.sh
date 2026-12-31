#!/bin/sh
# Lance tous les essais dans des conteneurs.
# CAPTURES=/un/dossier tests/lancer.sh garde aussi des copies d'ecran.
set -eu
cd "$(dirname "$0")/.."

echo "== Regles du jeu =="
docker run --rm --network none -v "$PWD":/jeu:ro -w /jeu node:24-alpine sh -c 'node --test tests/*.test.mjs'

echo "== Navigateurs =="
IMAGE=mcr.microsoft.com/playwright/python:v1.49.0-noble
if [ -n "${CAPTURES:-}" ]; then
  mkdir -p "$CAPTURES"
  set -- -v "$CAPTURES":/captures -e CAPTURES=/captures "$@"
fi
# L'image contient les navigateurs, pas forcement le module Python.
docker run --rm --init --ipc=host -v "$PWD":/jeu:ro -w /jeu -e PYTHONDONTWRITEBYTECODE=1 "$@" "$IMAGE" sh -c '
  python3 -c "import playwright" 2>/dev/null || pip install -q --root-user-action=ignore playwright==1.49.0
  python3 tests/e2e.py'
