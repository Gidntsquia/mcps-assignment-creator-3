// The prompts the driver sends: first draft, rewrite of flagged fields, and
// the critic. The first-draft prompt is strict on purpose (the tells list and
// a hand-written example are in it) so a clean round 1 is the normal case.
import { readFileSync } from 'node:fs';
import { loadSchema } from './schema.mjs';
import { loadTells } from './flag.mjs';

const ROOT = new URL('../', import.meta.url);
const read = (p) => readFileSync(new URL(p, ROOT), 'utf8');

export function example(type) {
  return JSON.parse(read(`fixtures/${type}.json`));
}

// Words the criteria name as AI prose that the fixed list leaves to the critic.
export const EXTRA_AVOID = ['explore', 'essential', 'key role', 'mysteries', 'secrets', 'wonders', 'magic', 'utilize', 'furthermore', 'additionally', 'Did you know', 'Get ready', 'Great job', 'Good luck', 'Have fun'];

const FIELD_GUIDE = {
  worksheet: `- items: 5 to 10 questions. A question with "choices" is multiple choice (3 or 4 choices, no letters in front) and its "answer" starts with the exact text of the right choice, then a short reason. A question without "choices" is short answer and its "answer" is the model answer.`,
  quiz: `- items: 6 to 12 questions, mostly multiple choice plus 1 to 3 short answer. Multiple choice: 4 choices, no letters in front, "answer" starts with the exact text of the right choice. Short answer: "answer" is the model answer.
- rubric: 2 or 3 rows for the short-answer questions. Each row is {"criterion", "levels": [meets, partly meets, not yet]}.`,
  lab: `- scenario (optional): up to 2 plain sentences of background facts. No hook.
- question: the testable question the lab answers.
- materials: short items, with amounts where they matter. safety: 2 to 4 short rules.
- steps: 5 to 9 numbered-in-order commands, one action each (do not write the numbers).
- data_table: {"columns": [2 to 5 short headings with units], "rows": number of blank rows}.
- items: 2 to 4 analysis questions, each with a model "answer".
- rubric: 3 rows, each {"criterion", "levels": [meets, partly meets, not yet]}.`,
  cer: `- scenario: up to 3 plain sentences of facts that set up the data. No hook, no story voice.
- data_table: {"columns": [2 to 4 headings], "rows": [[...], ...]} filled with numbers or short facts the student uses as evidence; every row has one cell per column. Use real, accurate science.
- question: the one question the student's claim answers.
- answer_key: {"claim", "evidence", "reasoning"}: a sample answer, each up to 40 words.
- rubric: exactly 3 rows with criterion "Claim", "Evidence" and "Reasoning", each {"criterion", "levels": [meets, partly meets, not yet]}.`,
};

function capsText() {
  const c = loadSchema()['x-caps'];
  return Object.values(c)
    .map((x) => `${x.label}: at most ${x.words} words, ${x.sentences} sentence${x.sentences === 1 ? '' : 's'}`)
    .join('; ');
}

function tellsText() {
  return loadTells()
    .map((t) => `- ${t.id} (${t.kind}): ${t.why} Bad: "${t.example}" Plain: ${t.plain}`)
    .join('\n');
}

export const WRITER_SYSTEM = `You write middle school science assignments for a Montgomery County Public Schools (MCPS) teacher. You fill JSON fields only; the page headings, directions, name/date/period line and section labels are fixed text the teacher's template adds. You write the way a science teacher types a worksheet: short, plain, direct, a little dull. You reply with one JSON object and nothing else.`;

const VOICE_RULES = `Voice rules (every field):
- Write like a teacher typing quickly. Short plain sentences. Ask questions directly. Give steps as commands.
- No introduction, summary, encouragement, praise, hook or wrap-up anywhere. No sentence about how interesting or important the topic is.
- No exclamation marks, no em dashes or en dashes (use a period or comma), no emoji, no colons used for a reveal, no "Hint:" style labels inside a field.
- Do not start with "Let's", "Imagine", "Have you ever wondered", "Did you know", "In this activity", "Welcome". Do not end with "Remember", "In conclusion", "Overall".
- No "not just X but Y", no "not only... but also", no stacks of three adjectives, no rhetorical question then answer.
- A question does not explain itself before asking. If background is needed, give one plain fact, then ask.
- Do not write points, scores, due dates, deadlines or the number of questions anywhere.
- Also avoid: ${EXTRA_AVOID.join(', ')}.

The fixed list of AI tells. None of these may appear:
${tellsText()}`;

export function draftPrompt(req) {
  const ex = example(req.type);
  const unitLine = req.unit
    ? `Unit (copy exactly into "unit"): ${req.unit.name}
Unit topics: ${req.unit.topics.join('; ')}
Allowed standards (put the one that best fits the topic in "standard"): ${req.unit.ngss.join(', ')}`
    : `Pick the unit that fits the topic from this list and copy its name exactly into "unit"; put one of that unit's codes in "standard":
${req.units.map((u) => `- ${u.name} (topics: ${u.topics.join('; ')}; standards: ${u.ngss.join(', ')})`).join('\n')}`;

  return `Teacher request: ${req.request}

Write a ${req.type} for grade ${req.grade} science on: ${req.topic}
"type": "${req.type}", "grade": ${req.grade}
${unitLine}
"estimated_minutes": a whole number, the minutes a typical student needs (usually 15 to 45).

Fields for a ${req.type}:
- title: a plain title naming the topic, such as "${ex.title}". At most 12 words.
${FIELD_GUIDE[req.type]}
Use only the fields shown in the example. Content must be accurate science at a grade ${req.grade} reading level.

Word caps (hard limits): ${capsText()}.

${VOICE_RULES}

Here is a finished ${req.type} a teacher wrote by hand. Match its shape, length and plain voice exactly. It is on a different topic; do not copy its content.
${JSON.stringify(ex, null, 2)}

Reply with the JSON object for the new assignment only.`;
}

export function rewritePrompt(assignment, problems) {
  const byPath = new Map();
  for (const p of problems) {
    if (!byPath.has(p.path)) byPath.set(p.path, []);
    byPath.get(p.path).push(p.text);
  }
  const lines = [...byPath].map(([path, list]) => {
    const cur = getPath(assignment, path);
    const shown = cur === undefined ? '(missing)' : JSON.stringify(cur);
    return `${path}\n  now: ${shown}\n  problems:\n${list.map((t) => `  - ${t}`).join('\n')}`;
  });
  return `These fields of a grade ${assignment.grade} science ${assignment.type} were flagged. Rewrite only these fields so every problem is gone, keeping the science and the meaning. Do not add new tells while fixing. Keep within the word caps (${capsText()}).

${VOICE_RULES}

Flagged fields:
${lines.join('\n\n')}

The whole assignment, for context only:
${JSON.stringify(assignment, null, 2)}

Reply with one JSON object whose keys are the flagged field paths exactly as written above and whose values are the new field values, for example {"items[2].prompt": "What does the cell membrane do?"}. If a problem is a missing or extra field, give the corrected value for that path (or null to remove an extra field). Reply with the JSON object only.`;
}

export const CRITIC_SYSTEM = read('.claude/agents/ai-prose-checker.md').replace(/^---[\s\S]*?---\s*/, '');

export function criticPrompt(assignment) {
  const fields = fieldLines(assignment);
  return `The fixed list of AI tells (data/ai-tells.json):
${loadTells().map((t) => `- ${t.id}: ${t.why} Example: "${t.example}"`).join('\n')}

The assignment (a grade ${assignment.grade} science ${assignment.type}), one field per line:
${fields.join('\n')}

Reply with the JSON array of findings, or [] if there are none.`;
}

// Only the fields the AI wrote: text a student or teacher reads.
const NOT_PROSE = new Set(['type', 'unit', 'standard']);
export function fieldLines(a) {
  const out = [];
  (function walk(v, path) {
    if (typeof v === 'string') {
      if (!NOT_PROSE.has(path)) out.push(`${path}: ${v}`);
    } else if (Array.isArray(v)) v.forEach((x, i) => walk(x, `${path}[${i}]`));
    else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) walk(x, path ? `${path}.${k}` : k);
  })(a, '');
  return out;
}

export function splitPath(path) {
  const keys = [];
  for (const part of String(path).split('.')) {
    const m = part.match(/^([^[\]]*)((?:\[\d+\])*)$/);
    if (!m) return null;
    if (m[1]) keys.push(m[1]);
    for (const n of m[2].matchAll(/\[(\d+)\]/g)) keys.push(Number(n[1]));
  }
  return keys;
}

export function getPath(obj, path) {
  const keys = splitPath(path);
  if (!keys) return undefined;
  let v = obj;
  for (const k of keys) {
    if (v == null || typeof v !== 'object') return undefined;
    v = v[k];
  }
  return v;
}

// Sets one field; null removes an object key. Returns false if the path does
// not lead anywhere in the assignment.
export function setPath(obj, path, value) {
  const keys = splitPath(path);
  if (!keys || !keys.length) return false;
  let v = obj;
  for (const k of keys.slice(0, -1)) {
    if (v == null || typeof v !== 'object' || !(k in v)) return false;
    v = v[k];
  }
  if (v == null || typeof v !== 'object') return false;
  const last = keys[keys.length - 1];
  if (value === null && !Array.isArray(v)) delete v[last];
  else v[last] = value;
  return true;
}
