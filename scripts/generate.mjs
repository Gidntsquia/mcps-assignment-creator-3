#!/usr/bin/env node
// Usage: node scripts/generate.mjs "<request>" <outdir>   (run through scripts/generate.sh)
//
// 1. Work out grade, unit, NGSS codes and type from the request and data/curriculum.json.
// 2. Ask the AI for the assignment as JSON fields only.
// 3. Run the validator and the word-list flagger.
// 4. Run the AI prose critic (.claude/agents/ai-prose-checker.md).
// 5. If anything is flagged, send just the flagged fields and the findings back
//    to the AI for a rewrite and go to 3. At most 3 rounds.
// Clean: writes assignment.json, assignment.html, assignment.docx,
// answer-key.html and answer-key.docx into <outdir>, prints one line, exits 0.
// Still flagged after round 3: writes nothing, prints
// "failed: AI prose remained after 3 rounds" and what is still flagged, exits 1.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseRequest, RequestError } from '../lib/request.mjs';
import { write, critique, parseJson, AIError } from '../lib/ai.mjs';
import { WRITER_SYSTEM, CRITIC_SYSTEM, draftPrompt, rewritePrompt, criticPrompt, getPath, setPath } from '../lib/prompts.mjs';
import { validate } from '../lib/validate.mjs';
import { flag, normalize } from '../lib/flag.mjs';
import { renderTo } from '../lib/render.mjs';

export const MAX_ROUNDS = 3;

const log = (msg) => process.stderr.write(`${msg}\n`);

// Findings from the critic, kept only when they point at a real field and
// quote words that are in it, so an invented finding cannot cost a round.
export function criticFindings(a, raw) {
  const list = Array.isArray(raw) ? raw : Array.isArray(raw?.findings) ? raw.findings : null;
  if (!list) throw new AIError('the critic did not reply with a JSON array');
  const kept = [];
  for (const f of list) {
    if (!f || typeof f !== 'object') continue;
    const field = String(f.field ?? f.path ?? '').trim();
    const quote = String(f.quote ?? f.text ?? '').trim();
    const value = getPath(a, field);
    if (typeof value !== 'string') {
      log(`  critic finding skipped (no field "${field}"): ${quote}`);
      continue;
    }
    if (quote && !normalize(value).toLowerCase().includes(normalize(quote).toLowerCase())) {
      log(`  critic finding skipped (quote not in ${field}): ${quote}`);
      continue;
    }
    kept.push({ path: field, kind: 'prose', match: quote || value, tell: String(f.tell || 'AI prose'), fix: f.fix ? String(f.fix) : '' });
  }
  return kept;
}

export function checkRound(a, req, { critic = true } = {}) {
  const problems = [];
  if (!a || typeof a !== 'object' || Array.isArray(a)) {
    return [{ path: '(top)', kind: 'invalid', text: 'the reply must be one JSON object' }];
  }
  for (const e of validate(a)) problems.push({ path: e.path, kind: 'invalid', text: e.message });
  if (a.type !== req.type) problems.push({ path: 'type', kind: 'invalid', text: `must be "${req.type}" for this request` });
  if (a.grade !== req.grade) problems.push({ path: 'grade', kind: 'invalid', text: `must be ${req.grade} for this request` });
  if (req.unit && a.unit !== req.unit.name) problems.push({ path: 'unit', kind: 'invalid', text: `must be "${req.unit.name}" for this request` });

  for (const h of flag(a)) {
    problems.push({ path: h.path, kind: 'prose', match: h.match, tell: h.tell, text: `AI tell "${h.tell}": "${h.match}". ${h.why}` });
  }
  if (critic) {
    const found = criticFindings(a, parseJson(critique(CRITIC_SYSTEM, criticPrompt(a)), 'array'));
    for (const f of found) {
      problems.push({ ...f, text: `AI prose (${f.tell}): "${f.match}"${f.fix ? `. Fix: ${f.fix}` : ''}` });
    }
  }
  return problems;
}

function applyRewrite(a, reply) {
  // A full assignment back (as a test stand-in gives) replaces the draft.
  if (reply && typeof reply === 'object' && !Array.isArray(reply) && 'type' in reply && 'title' in reply) return reply;
  if (!reply || typeof reply !== 'object' || Array.isArray(reply)) throw new AIError('the rewrite reply was not a JSON object');
  const next = structuredClone(a);
  for (const [path, value] of Object.entries(reply)) {
    if (!setPath(next, path, value)) log(`  rewrite skipped unknown field ${path}`);
  }
  return next;
}

function describe(p) {
  if (p.kind === 'prose') return `  ${p.path}: "${p.match}" (${p.tell})`;
  return `  ${p.path}: ${p.text}`;
}

export function generate(request, outdir) {
  const req = parseRequest(request);
  log(`request: grade ${req.grade} ${req.type}, unit ${req.unit ? `"${req.unit.name}"` : '(AI picks from the grade list)'}, topic "${req.topic}"`);

  let a = parseJson(write(WRITER_SYSTEM, draftPrompt(req)));
  let problems = [];
  for (let round = 1; round <= MAX_ROUNDS; round++) {
    problems = checkRound(a, req);
    if (!problems.length) {
      log(`round ${round}: clean`);
      mkdirSync(outdir, { recursive: true });
      const json = join(outdir, 'assignment.json');
      writeFileSync(json, JSON.stringify(a, null, 2) + '\n');
      const files = [json, ...renderTo(a, outdir)];
      return { ok: true, files, rounds: round };
    }
    log(`round ${round}: ${problems.length} problem${problems.length === 1 ? '' : 's'}`);
    for (const p of problems) log(describe(p));
    if (round < MAX_ROUNDS) a = applyRewrite(a, parseJson(write(WRITER_SYSTEM, rewritePrompt(a, problems))));
  }
  return { ok: false, problems };
}

function main() {
  const [request, outdir] = process.argv.slice(2);
  if (!request || !outdir) {
    console.error('usage: scripts/generate.sh "<request>" <outdir>');
    console.error('example: scripts/generate.sh "grade 7 lab on cell membranes" out/cell-lab');
    process.exit(2);
  }
  let result;
  try {
    result = generate(request, outdir);
  } catch (e) {
    if (e instanceof RequestError || e instanceof AIError) {
      console.log(`error: ${e.message}`);
      process.exit(2);
    }
    throw e;
  }
  if (result.ok) {
    console.log(`wrote ${result.files.join(', ')}`);
    return;
  }
  const prose = result.problems.filter((p) => p.kind === 'prose');
  const invalid = result.problems.filter((p) => p.kind !== 'prose');
  console.log(prose.length ? `failed: AI prose remained after ${MAX_ROUNDS} rounds` : `failed: the assignment still broke the rules after ${MAX_ROUNDS} rounds`);
  if (prose.length) {
    console.log('still flagged:');
    for (const p of prose) console.log(describe(p));
  }
  if (invalid.length) {
    console.log('still invalid:');
    for (const p of invalid) console.log(describe(p));
  }
  process.exit(1);
}

if (import.meta.url === `file://${process.argv[1]}`) main();
