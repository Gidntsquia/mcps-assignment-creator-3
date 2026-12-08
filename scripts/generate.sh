#!/usr/bin/env bash
# Usage: scripts/generate.sh "<request>" <outdir>
# Turns a teacher request such as "grade 7 lab on cell membranes" into
# <outdir>/assignment.json, assignment.html, assignment.docx, answer-key.html
# and answer-key.docx. Up to 3 rounds of checks and rewrites; if AI prose is
# still flagged after round 3 it writes nothing, prints
# "failed: AI prose remained after 3 rounds" and what was flagged, and exits 1.
#
# The AI is `claude -p` (your Claude subscription) unless replaced:
#   MCPS_GENERATE_CMD  shell command for every writing call (prompt on stdin, assignment JSON on stdout)
#   MCPS_CRITIC_CMD    shell command for the critic (prints a JSON array of findings, [] = clean)
#   MCPS_AI            adapter name: claude (default) or gemini (not built; see lib/ai.mjs)
#   MCPS_CLAUDE_MODEL  optional model name passed to claude --model
set -euo pipefail
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
exec node "$here/generate.mjs" "$@"
