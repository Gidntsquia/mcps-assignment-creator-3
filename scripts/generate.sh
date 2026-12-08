#!/usr/bin/env bash
# Usage: scripts/generate.sh "<request>" <outdir>
# Turns a teacher request such as "grade 7 lab on cell membranes" into a checked
# assignment in <outdir>. See scripts/generate.mjs for the steps and lib/ai.mjs
# for the AI adapter (claude -p by default; MCPS_GENERATE_CMD and
# MCPS_CRITIC_CMD replace the AI for tests).
set -euo pipefail
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
exec node "$here/generate.mjs" "$@"
