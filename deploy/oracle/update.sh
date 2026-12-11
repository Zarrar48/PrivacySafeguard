#!/usr/bin/env bash
# Pulls the latest code and rebuilds the hosted backend.
set -euo pipefail
cd "$(dirname "$0")"
git pull --ff-only
docker compose up -d --build
docker compose ps
