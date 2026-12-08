// The driver behind scripts/generate.sh:
//   (1) grade, unit, NGSS code and type from the request (lib/request.mjs);
//   (2) the AI writes the assignment as JSON fields only;
//   (3) validator and word-list flagger; (4) the critic agent;
//   (5) anything flagged goes back to the AI, just those fields and their
//       findings, and the loop returns to (3). At most 3 rounds.
// All AI calls go through aiCommand()/runAI(), the one adapter.
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { parseRequest } from './request.mjs';
import { validate } from './validate.mjs';
import { flag, loadTells, normalize } from './flag.mjs';
import { loadSchema, resolve, branchFor } from './schema.mjs';
import { strings } from './text.mjs';
import { renderTo } from './render.mjs';

const ROOT = new URL('../', import.meta.url);
export const ROUNDS = 3;
export const FAILED = `failed: AI prose remained after ${ROUNDS} rounds`;
// Fields the driver sets from the request; the AI does not write them.
const META = new Set(['type', 'grade', 'unit', 'standard', 'estimated_minutes']);

const say = (line) => process.stderr.write(line + '\n');
const readText = (p) => readFileSync(new URL(p, ROOT), 'utf8');

// ---------------------------------------------------------------- adapter --
//
// One adapter for every AI call. role is 'write' (first draft and rewrites) or
// 'critic'. Returns {shell} for a test command or {cmd, args} for a program.
//
// Default: `claude -p`, which runs on the user's Claude subscription through
// the Claude Code command-line tool. No API key is read or needed.
//
// Gemini seam: MCPS gives staff Gemini, so the end product will call it. To add
// it, return the command for the Gemini command-line tool here under
// MCPS_AI=gemini (prompt on stdin, answer on stdout, system text passed the
// way that tool takes it). Nothing else in the driver changes. It is not built.
export function aiCommand(role, env = process.env, system = '') {
  const test = role === 'write' ? env.MCPS_GENERATE_CMD : env.MCPS_CRITIC_CMD;
  if (test) return { shell: test };
  const ai = (env.MCPS_AI || 'claude').toLowerCase();
  if (ai === 'gemini') {
    throw new Error('the Gemini adapter is not built yet; see aiCommand() in lib/generate.mjs for where it goes. Unset MCPS_AI to use claude -p.');
  }
  if (ai !== 'claude') throw new Error(`MCPS_AI=${env.MCPS_AI} is not a known adapter; use claude`);
  const args = ['-p', '--tools', '', '--no-session-persistence', '--disable-slash-commands', '--strict-mcp-config'];
  if (system) args.push('--system-prompt', system);
  if (env.MCPS_CLAUDE_MODEL) args.push('--model', env.MCPS_CLAUDE_MODEL);
  return { cmd: 'claude', args };
}

export function runAI(role, prompt, system = '', env = process.env) {
  const c = aiCommand(role, env, system);
  const opts = { input: c.shell ? (system ? `${system}\n\n${prompt}` : prompt) : prompt, encoding: 'utf8', maxBuffer: 32 << 20, timeout: 15 * 60 * 1000 };
  const r = c.shell ? spawnSync('sh', ['-c', c.shell], opts) : spawnSync(c.cmd, c.args, opts);
  if (r.error && r.error.code !== 'EPIPE') {
    if (r.error.code === 'ENOENT') throw new Error(`could not run ${c.cmd}; install Claude Code and sign in with \`claude\``);
    throw new Error(`${role} call failed: ${r.error.message}`);
  }
  if (r.status !== 0) throw new Error(`${role} call exited ${r.status}: ${(r.stderr || r.stdout || '').trim().slice(0, 500)}`);
  return r.stdout;
}

// ------------------------------------------------------------ JSON reading --

export function parseJSON(text, open = '{') {
  const close = open === '{' ? '}' : ']';
  const t = String(text).trim();
  const tries = [t];
  const fence = t.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (fence) tries.push(fence[1]);
  const a = t.indexOf(open);
  const b = t.lastIndexOf(close);
  if (a >= 0 && b > a) tries.push(t.slice(a, b + 1));
  for (const s of tries) {
    try {
      const v = JSON.parse(s);
      if (open === '[' ? Array.isArray(v) : v && typeof v === 'object' && !Array.isArray(v)) return v;
    } catch {}
  }
  return null;
}

// --------------------------------------------------------------- fields ----

function parsePath(path) {
  return path.split(/\.|(?=\[)/).map((p) => (p.startsWith('[') ? Number(p.slice(1, -1)) : p));
}

export function getPath(obj, path) {
  return parsePath(path).reduce((o, k) => (o == null ? undefined : o[k]), obj);
}

function aiStrings(a) {
  return [...strings(a)].filter(([p]) => !META.has(p));
}

// Sets new text on paths that already hold AI-written text; others are ignored.
export function applyFields(a, fields) {
  const b = structuredClone(a);
  for (const [path, value] of Object.entries(fields || {})) {
    if (META.has(path) || typeof value !== 'string' || typeof getPath(b, path) !== 'string') continue;
    const keys = parsePath(path);
    const parent = keys.slice(0, -1).reduce((o, k) => o[k], b);
    parent[keys.at(-1)] = value;
  }
  return b;
}

// The word and sentence cap for one field path, as plain text.
export function capFor(a, path, schema = loadSchema()) {
  let node = branchFor(schema, a);
  for (const k of parsePath(path)) {
    node = resolve(schema, node);
    if (!node) return '';
    node = typeof k === 'number' ? node.items : node.properties?.[k];
  }
  node = resolve(schema, node);
  const cap = node && schema['x-caps'][node['x-cap']];
  return cap ? `${cap.label}, at most ${cap.words} words and ${cap.sentences} sentence${cap.sentences > 1 ? 's' : ''}` : '';
}

// ------------------------------------------------------------- prompts -----

function tellsBlock() {
  return loadTells()
    .map((t) => `- ${t.id} (${t.kind}): never write things like "${t.example}". ${t.why} Plain: ${t.plain}`)
    .join('\n');
}

const RULES = `Rules for every field you write:
- Write like a science teacher typing a worksheet: short, plain, direct sentences at a grade 6 to 8 reading level.
- Ask each question directly. Do not explain or teach before the question. Give only the facts or numbers the question needs.
- No introduction, summary, encouragement, praise or story hook anywhere. No "Let's", "explore", "Imagine", "Have you ever wondered", "Did you know", "In this activity", "Remember", "In conclusion".
- No em dash or en dash in any field; use a comma or a period. No exclamation marks. No emoji. No "Hint:" or other label followed by a colon at the start of a field.
- No lists of three adjectives, no "not just X but Y", no question followed by its own answer in the same field.
- No points, due dates, deadlines or question counts. The teacher gives those in Canvas or aloud.
- Multiple-choice choices carry no letters. The answer starts with the exact text of the right choice, then one short reason.
- Answer-key entries give the answer and the reason in one to three plain sentences.
- Rubric rows: three levels in order meets, partly meets, not yet. Each cell says what the work has, not how good it is ("Names two parts of the cell", not "Shows an excellent understanding").`;

const PLAIN = `Plain teacher wording next to AI wording (write the plain kind):
- AI: "Let's explore the fascinating journey of a water droplet!" Plain: "Where does the water in a puddle go on a sunny day?"
- AI: "Imagine you are a scientist studying cells. What crucial role does the membrane play?" Plain: "What does the cell membrane do?"
- AI: "Plants are amazing organisms that make their own food through photosynthesis. Can you explain how?" Plain: "How does a plant make its own food?"
- AI: "Great job! Remember, scientists are curious, careful, and creative." Plain: (write nothing)
- AI: "Demonstrates an exceptional, insightful understanding of the concept." Plain: "Names the cause and gives one example from the data."
- AI: "The Moon doesn't just reflect light — it tells a story." Plain: "The Moon reflects light from the Sun."`;

const TYPE_NOTES = {
  worksheet: 'A worksheet: 6 to 10 items, a mix of multiple choice (4 choices) and short answer.',
  quiz: 'A quiz: 8 to 12 items, mostly multiple choice (4 choices) with 2 or 3 short answer, and a rubric for the short-answer items.',
  lab: 'A lab investigation that a grade 6 to 8 class can do in one period with common school materials. data_table.rows is the number of blank rows to print. items are 3 to 5 analysis questions. A scenario of facts is optional.',
  cer: 'A CER task: one short scenario of plain facts (at most 40 words, no story voice), a filled data table the student uses as evidence, one question, a sample claim, evidence and reasoning as the answer key, and a rubric with exactly three rows whose criterion is Claim, Evidence and Reasoning.',
};

function requestBlock(req) {
  return `The request: "${req.request}"
Grade: ${req.grade}
Type: ${req.type}
Topic: ${req.topic}
MCPS unit: ${req.unit} (unit topics: ${req.unitTopics.join(', ')})
NGSS standard: ${req.standard} (${req.standardText})`;
}

function exampleBlock(req) {
  const ex = readText(`fixtures/${req.type}.json`);
  return `Here is a finished ${req.type} on a different topic, written by a teacher. Use the same JSON fields and shape, the same length of fields and the same plain voice. Do not reuse its topic.
${ex}`;
}

function capsBlock() {
  const caps = loadSchema()['x-caps'];
  return 'Word caps: ' + Object.values(caps).map((c) => `${c.label} ${c.words} words`).join('; ') + '. At most 3 sentences in any field; a title is one sentence.';
}

export function draftPrompt(req) {
  return `You write one middle school science assignment for a Montgomery County Public Schools teacher. You fill the JSON fields only. Headings, directions, the name/date/period line and section labels are fixed text in the page templates, so do not write any of them.

${requestBlock(req)}

${TYPE_NOTES[req.type]}
Set "type" to "${req.type}", "grade" to ${req.grade}, "unit" to "${req.unit}", "standard" to "${req.standard}", and "estimated_minutes" to the minutes a typical student needs.

${capsBlock()}

${RULES}

${PLAIN}

Every one of these AI tells is banned in every field:
${tellsBlock()}

${exampleBlock(req)}

Answer with the assignment JSON only: no code fence, no words before or after it.`;
}

function findingLine(f) {
  return `  - ${f.quote ? `"${f.quote}": ` : ''}${f.tell}${f.fix ? ` (fix: ${f.fix})` : ''}`;
}

export function rewritePrompt(a, findings) {
  const byPath = new Map();
  for (const f of findings) {
    if (!byPath.has(f.path)) byPath.set(f.path, []);
    byPath.get(f.path).push(f);
  }
  const blocks = [...byPath].map(([path, fs]) => {
    const cap = capFor(a, path);
    return `Field ${path}${cap ? ` (${cap})` : ''}:\n  Text: ${JSON.stringify(getPath(a, path))}\n  Findings:\n${fs.map(findingLine).join('\n')}`;
  });
  return `These fields of a grade ${a.grade} science ${a.type} on "${a.title}" were flagged. Rewrite each one so that every finding is gone. Keep the science and the meaning. Keep each field inside its cap. Write it the way a teacher would type it, plainly.

${blocks.join('\n\n')}

${RULES}

Banned AI tells (any of these in your new text fails it again):
${loadTells().map((t) => t.id).join(', ')}

Answer with JSON only, no code fence, in this form, one entry per field above:
{"fields": {${[...byPath.keys()].map((p) => `"${p}": "new text"`).join(', ')}}}`;
}

function wholePrompt(req, a, findings) {
  return `${draftPrompt(req)}

Your last answer could not be used, so write the whole assignment again. What was wrong with it:
${findings.map((f) => `- ${f.path}: ${f.quote ? `"${f.quote}" ` : ''}${f.tell}`).join('\n')}
${a ? `\nThe last usable version, to fix:\n${JSON.stringify(a, null, 2)}` : ''}`;
}

// ----------------------------------------------------------- checking ------

function criticSystem() {
  const agent = readText('.claude/agents/ai-prose-checker.md').replace(/^---[\s\S]*?---\s*/, '');
  const list = loadTells().map((t) => `- ${t.id} (${t.kind}): ${t.why} Example: "${t.example}"`).join('\n');
  return `${agent}\n\n## The tells list (data/ai-tells.json)\n\n${list}\n\n## A plain example that passes\n\nThis hand-written assignment is clean. Text as plain as this is not a finding.\n\n${readText('fixtures/worksheet.json')}`;
}

function criticPrompt(a) {
  const lines = aiStrings(a).map(([p, v]) => `${p}: ${v}`);
  return `Check this grade ${a.grade} science ${a.type}. Each line is a field path, a colon, then the field's text.\n\n${lines.join('\n')}\n\nAnswer with the JSON array of findings only.`;
}

// Turns the critic's answer into findings. No finding is dropped: the critic
// is harsh by design, and a finding it could not quote word for word still
// goes back to the writer. A finding whose path is not a field the AI wrote is
// moved to the field that holds its quote, or else kept as a whole-assignment
// finding, which sends the whole assignment back for a rewrite.
export function criticFindings(raw, a) {
  const arr = parseJSON(raw, '[');
  if (!arr) throw new Error(`the critic gave no JSON array: ${String(raw).trim().slice(0, 200)}`);
  const fields = aiStrings(a);
  const has = (v, q) => normalize(v).toLowerCase().includes(normalize(q).toLowerCase());
  const out = [];
  for (const f of arr) {
    if (f == null) continue;
    if (typeof f !== 'object') {
      out.push({ path: '(whole)', quote: '', tell: String(f), fix: '', by: 'critic' });
      continue;
    }
    const quote = typeof f.quote === 'string' ? f.quote.trim() : '';
    let tell = String(f.tell || f.reason || f.issue || 'AI prose');
    const fix = f.fix ? String(f.fix) : '';
    let path = typeof f.path === 'string' ? f.path.trim() : '';
    const real = path && !META.has(path) && typeof getPath(a, path) === 'string';
    if (!real) {
      const hit = quote && fields.find(([, v]) => has(v, quote));
      path = hit ? hit[0] : '(whole)';
      if (!hit && f.path) tell += ` (the critic named "${f.path}")`;
    } else if (quote && !has(getPath(a, path), quote)) {
      tell += ' (quote not found word for word in the field)';
    }
    out.push({ path, quote, tell, fix, by: 'critic' });
  }
  return out;
}

export function runCritic(a) {
  const system = criticSystem();
  const prompt = criticPrompt(a);
  try {
    return criticFindings(runAI('critic', prompt, system), a);
  } catch (e) {
    if (/critic gave no JSON/.test(e.message)) return criticFindings(runAI('critic', prompt, system), a);
    throw e;
  }
}

export function check(a, req) {
  const findings = [];
  if (a.type !== req.type) findings.push({ path: 'type', quote: '', tell: `must be "${req.type}", the type the teacher asked for`, by: 'driver' });
  for (const e of validate(a)) findings.push({ path: e.path, quote: '', tell: e.message, by: 'validator' });
  for (const h of flag(a)) findings.push({ path: h.path, quote: h.match, tell: `${h.tell}: ${h.why}`, by: 'flagger' });
  if (!findings.some((f) => f.path === 'type' || f.path === '(top)')) findings.push(...runCritic(a));
  return findings;
}

function withMeta(a, req) {
  return { ...a, grade: req.grade, unit: req.unit, standard: req.standard };
}

// --------------------------------------------------------------- driver ----

export function generate(request, outdir) {
  const req = parseRequest(request);
  say(`request: grade ${req.grade} ${req.type}, unit "${req.unit}", standard ${req.standard}`);
  let a = null;
  let findings = [];
  let whole = true;
  for (let round = 1; round <= ROUNDS; round++) {
    const prompt = round === 1 ? draftPrompt(req) : whole ? wholePrompt(req, a, findings) : rewritePrompt(a, findings);
    say(`round ${round}: ${round === 1 ? 'writing the first draft' : whole ? 'writing the whole assignment again' : `rewriting ${new Set(findings.map((f) => f.path)).size} flagged fields`}`);
    const reply = parseJSON(runAI('write', prompt));
    if (!reply) {
      findings = [{ path: '(top)', quote: '', tell: 'the answer was not JSON', by: 'driver' }];
      whole = true;
      say(`round ${round}: the answer was not JSON`);
      continue;
    }
    if (typeof reply.type === 'string') a = reply;
    else if (a) a = applyFields(a, reply.fields && typeof reply.fields === 'object' ? reply.fields : reply);
    else {
      findings = [{ path: '(top)', quote: '', tell: 'the answer was not a whole assignment', by: 'driver' }];
      whole = true;
      continue;
    }
    a = withMeta(a, req);
    findings = check(a, req);
    if (!findings.length) {
      say(`round ${round}: clean`);
      mkdirSync(outdir, { recursive: true });
      const json = join(outdir, 'assignment.json');
      writeFileSync(json, JSON.stringify(a, null, 2) + '\n');
      return { ok: true, files: [json, ...renderTo(a, outdir)], rounds: round };
    }
    whole = findings.some((f) => typeof getPath(a, f.path) !== 'string' || META.has(f.path));
    say(`round ${round}: ${findings.length} finding${findings.length === 1 ? '' : 's'} in ${new Set(findings.map((f) => f.path)).size} field${findings.length === 1 ? '' : 's'}`);
  }
  return { ok: false, findings };
}

export function main(argv) {
  const [request, outdir] = argv;
  if (!request || !outdir) {
    console.error('usage: bash scripts/generate.sh "<request>" <outdir>   (for example: bash scripts/generate.sh "grade 7 lab on cell membranes" out/lab)');
    return 2;
  }
  let r;
  try {
    r = generate(request, outdir);
  } catch (e) {
    console.error(`error: ${e.message}`);
    return 2;
  }
  if (r.ok) {
    console.log(`wrote ${r.files.join(', ')}`);
    return 0;
  }
  console.log(FAILED);
  for (const f of r.findings) console.log(`- ${f.path}: ${f.quote ? `"${f.quote}" ` : ''}(${f.tell})`);
  return 1;
}
