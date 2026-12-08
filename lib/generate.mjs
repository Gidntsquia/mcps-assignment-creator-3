// The driver behind scripts/generate.sh.
//   1. work out grade, unit, NGSS code and type from the request (lib/request.mjs)
//   2. ask the AI for the assignment as JSON fields only (lib/prompt.mjs, lib/ai.mjs)
//   3. run the validator and the word-list flagger
//   4. run the critic agent (.claude/agents/ai-prose-checker.md)
//   5. if anything is flagged, send just the flagged fields and the findings back
//      for a rewrite and go to 3. At most 3 rounds.
// Clean: writes the five files. Still flagged after round 3: writes nothing.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { parseRequest } from './request.mjs';
import { firstDraftPrompt, rewritePrompt, FIXED_FIELDS } from './prompt.mjs';
import { ask, parseJson } from './ai.mjs';
import { validate } from './validate.mjs';
import { flag, normalize, loadTells } from './flag.mjs';
import { strings } from './text.mjs';
import { renderTo } from './render.mjs';

const ROOT = new URL('../', import.meta.url);
export const MAX_ROUNDS = 3;

// ---- field paths such as items[2].prompt or data_table.rows[1][0] ----

export function parsePath(path) {
  const keys = [];
  for (const m of String(path).matchAll(/([^.[\]]+)|\[(\d+)\]/g)) keys.push(m[2] !== undefined ? Number(m[2]) : m[1]);
  return keys;
}

export function getPath(obj, path) {
  return parsePath(path).reduce((o, k) => (o == null ? undefined : o[k]), obj);
}

export function setPath(obj, path, value) {
  const keys = parsePath(path);
  if (!keys.length) return false;
  let o = obj;
  for (const k of keys.slice(0, -1)) {
    if (o == null || typeof o !== 'object' || !(k in o)) return false;
    o = o[k];
  }
  if (o == null || typeof o !== 'object') return false;
  o[keys[keys.length - 1]] = value;
  return true;
}

// ---- the critic ----

export function criticSystem() {
  const text = readFileSync(new URL('.claude/agents/ai-prose-checker.md', ROOT), 'utf8');
  return text.replace(/^---\n[\s\S]*?\n---\n/, '').trim();
}

// Text fields the AI wrote, as "path: text" lines. Fixed fields are left out.
export function aiFields(a) {
  return [...strings(a)].filter(([p]) => !FIXED_FIELDS.includes(p));
}

export function criticPrompt(a, tells = loadTells()) {
  const fields = aiFields(a).map(([p, v]) => `${p}: ${JSON.stringify(v)}`).join('\n');
  return `The fixed tells list from data/ai-tells.json (catch these and everything else that reads as AI):
${tells.map((t) => `- ${t.id}: ${t.why} e.g. "${t.example}"`).join('\n')}

The assignment (grade ${a.grade} science ${a.type}). Each line is a field path, then the text in that field:
${fields}

Reply with only a JSON array of findings, [{"field": "...", "quote": "...", "tell": "..."}], or [] if there is no AI prose.`;
}

const squash = (s) => normalize(s).toLowerCase().replace(/\s+/g, ' ').trim();

// Keeps the findings that quote words really in the assignment, fixing the
// field path when the quote is in a different field than named.
export function checkFindings(a, findings) {
  if (!Array.isArray(findings)) throw new Error('the critic did not reply with a JSON array');
  const fields = aiFields(a);
  const out = [];
  for (const f of findings) {
    if (!f || typeof f !== 'object') continue;
    const quote = String(f.quote ?? f.text ?? '').trim();
    const tell = String(f.tell ?? f.reason ?? 'AI prose').trim();
    const parts = squash(quote).split(/\s*(?:\.\.\.|…)\s*/).filter(Boolean);
    const has = (v) => parts.length > 0 && parts.every((p) => squash(v).includes(p));
    const named = fields.find(([p]) => p === f.field);
    if (named && has(named[1])) out.push({ field: named[0], quote, tell });
    else {
      const other = fields.find(([, v]) => has(v));
      if (other) out.push({ field: other[0], quote, tell });
    }
  }
  return out;
}

export function runCritic(a) {
  return checkFindings(a, parseJson(ask('critic', criticPrompt(a), { system: criticSystem() })));
}

// ---- one round of checks ----

export function review(a, { critic = true } = {}) {
  const errors = validate(a);
  const hits = flag(a);
  const findings = critic ? runCritic(a) : [];
  return { errors, hits, findings, clean: !errors.length && !hits.length && !findings.length };
}

// Groups the problems by field for the rewrite prompt.
export function collect(a, { errors, hits, findings }) {
  const byPath = new Map();
  const general = [];
  const add = (path, problem) => {
    const text = getPath(a, path);
    if (typeof text !== 'string' || FIXED_FIELDS.includes(path)) return general.push(`${path}: ${problem}`);
    if (!byPath.has(path)) byPath.set(path, { path, text, problems: [] });
    byPath.get(path).problems.push(problem);
  };
  for (const e of errors) add(e.path, e.message);
  for (const h of hits) add(h.path, `AI tell "${h.match}" (${h.tell}: ${h.why})`);
  for (const f of findings) add(f.field, `reviewer flagged "${f.quote}" (${f.tell})`);
  return { flagged: [...byPath.values()], general };
}

export function applyFixes(a, reply) {
  if (reply && typeof reply === 'object' && !Array.isArray(reply) && 'type' in reply && !('fixes' in reply)) return reply;
  const fixes = reply && typeof reply === 'object' ? (reply.fixes ?? reply) : {};
  const next = structuredClone(a);
  for (const [path, value] of Object.entries(fixes)) {
    if (FIXED_FIELDS.includes(path)) continue;
    setPath(next, path, value);
  }
  return next;
}

export function fixFields(a, req) {
  if (!a || typeof a !== 'object' || Array.isArray(a)) return a;
  for (const k of FIXED_FIELDS) a[k] = req[k];
  return a;
}

export function remainingLines({ errors, hits, findings }) {
  return [
    ...hits.map((h) => `${h.path}: "${h.match}" (${h.tell})`),
    ...findings.map((f) => `${f.field}: "${f.quote}" (${f.tell})`),
    ...errors.map((e) => `${e.path}: ${e.message}`),
  ];
}

// Returns { ok, lines, files?, assignment?, rounds }. Never writes on failure.
export function generate(request, outdir, { log = () => {} } = {}) {
  const req = { ...parseRequest(request), request };
  log(`request: grade ${req.grade} ${req.type}, unit "${req.unit}", standard ${req.standard}, topic "${req.topic}"`);

  let a = null;
  let last = null;
  let prompt = firstDraftPrompt(req);
  for (let round = 1; round <= MAX_ROUNDS; round++) {
    let reply;
    try {
      reply = parseJson(ask('write', prompt));
    } catch (e) {
      if (/not JSON/.test(e.message)) reply = null;
      else throw e;
    }
    a = round === 1 || a === null ? reply : applyFixes(a, reply);
    if (!a || typeof a !== 'object' || Array.isArray(a)) {
      last = { errors: [{ path: '(top)', message: 'the AI reply was not one JSON object' }], hits: [], findings: [] };
      log(`round ${round}: the AI reply was not one JSON object`);
      a = null;
      prompt = `${firstDraftPrompt(req)}\n\nYour last reply was not one JSON object. Reply with the JSON object only.`;
      continue;
    }
    fixFields(a, req);
    const structural = validate(a).some((e) => /is required|is not an allowed field|must be (?:one of|object|array|string|integer)|entries/.test(e.message));
    last = review(a, { critic: !structural });
    if (last.clean) {
      mkdirSync(outdir, { recursive: true });
      const json = join(outdir, 'assignment.json');
      writeFileSync(json, JSON.stringify(a, null, 2) + '\n');
      const files = [json, ...renderTo(a, outdir)];
      log(`round ${round}: clean`);
      return { ok: true, files, assignment: a, rounds: round };
    }
    const { flagged, general } = collect(a, last);
    log(`round ${round}: ${remainingLines(last).length} problem(s) in ${flagged.length + general.length} field(s)${round < MAX_ROUNDS ? ', sending them back for a rewrite' : ''}`);
    for (const l of remainingLines(last)) log(`  ${l}`);
    prompt = rewritePrompt(req, flagged, general);
  }
  const prose = last.hits.length + last.findings.length > 0;
  return {
    ok: false,
    rounds: MAX_ROUNDS,
    message: prose ? `failed: AI prose remained after ${MAX_ROUNDS} rounds` : `failed: the assignment still broke the schema or caps after ${MAX_ROUNDS} rounds`,
    lines: remainingLines(last),
  };
}
