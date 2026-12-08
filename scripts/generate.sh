#!/usr/bin/env bash
# Usage: bash scripts/generate.sh "<request>" <outdir>
# Turns a teacher request such as "grade 7 lab on cell membranes" into a checked
# assignment: <outdir>/assignment.json, assignment.html, assignment.docx,
# answer-key.html and answer-key.docx. The AI writes, the validator, the
# word-list flagger and the critic agent check, and flagged fields go back for a
# rewrite, at most 3 rounds. If AI prose is still flagged after round 3, nothing
# is written and the script exits 1 with the list of what was flagged.
#
# AI: `claude -p` on your Claude subscription by default (see aiCommand() in
# lib/generate.mjs, which is also where a Gemini adapter goes).
# Tests replace the AI with MCPS_GENERATE_CMD (prompt on stdin, assignment JSON
# on stdout) and MCPS_CRITIC_CMD (prints a JSON array of findings; [] is clean).
set -euo pipefail
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
exec node "$here/generate.mjs" "$@"
