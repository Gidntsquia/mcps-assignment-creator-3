// The prompts sent to the AI. The field list in the first-draft prompt is
// built from schema/assignment.schema.json, so the schema stays the one place
// that says what an assignment holds and how long each field may be.
import { readFileSync } from 'node:fs';
import { loadSchema, resolve, branchFor } from './schema.mjs';
import { loadTells } from './flag.mjs';

const ROOT = new URL('../', import.meta.url);

// Fields the driver sets itself from the request; the AI copies them as given.
export const FIXED_FIELDS = ['type', 'grade', 'unit', 'standard'];

export function loadFixture(type) {
  return JSON.parse(readFileSync(new URL(`fixtures/${type}.json`, ROOT), 'utf8'));
}

function capText(root, s) {
  const cap = s['x-cap'] && root['x-caps'][s['x-cap']];
  if (!cap) return '';
  return `, at most ${cap.words} words and ${cap.sentences} sentence${cap.sentences === 1 ? '' : 's'}`;
}

function countText(s) {
  if (s.minItems !== undefined && s.maxItems !== undefined) return `${s.minItems} to ${s.maxItems}`;
  if (s.minItems !== undefined) return `at least ${s.minItems}`;
  return `at most ${s.maxItems}`;
}

// One line per field, indented for nested fields, from the schema.
export function describeFields(root, node, indent = '', name = null, required = true) {
  const s = resolve(root, node);
  const lines = [];
  const desc = s.description ? `: ${s.description}` : '';
  const opt = required ? '' : ' (optional)';
  const label = name ? `${indent}- "${name}"${opt}` : null;
  if (s.type === 'object') {
    if (label) lines.push(`${label}: object${desc}`);
    const req = new Set(s.required || []);
    for (const [k, v] of Object.entries(s.properties || {})) {
      lines.push(...describeFields(root, v, name ? indent + '  ' : indent, k, req.has(k)));
    }
  } else if (s.type === 'array') {
    const it = resolve(root, s.items);
    if (it.type === 'object') {
      lines.push(`${label}: list of ${countText(s)} objects${desc}. Each one has:`);
      lines.push(...describeFields(root, it, indent + '  ', null));
    } else if (it.type === 'array') {
      const inner = resolve(root, it.items);
      lines.push(`${label}: list of ${countText(s)} rows; each row is a list of ${countText(it)} strings${capText(root, inner)}${desc}`);
    } else {
      lines.push(`${label}: list of ${countText(s)} strings${capText(root, it)}${desc}${it.description ? ` ${it.description}` : ''}`);
    }
  } else if ('const' in s) {
    lines.push(`${label}: always ${JSON.stringify(s.const)}`);
  } else if (s.type === 'integer') {
    lines.push(`${label}: whole number from ${s.minimum} to ${s.maximum}${desc}`);
  } else {
    lines.push(`${label}: string${capText(root, s)}${desc}`);
  }
  return lines;
}

export function tellsText(tells = loadTells()) {
  return tells.map((t) => `- ${t.id} (${t.kind}): ${t.why} Example of the tell: "${t.example}". Plain fix: ${t.plain}`).join('\n');
}

const PLAIN_EXAMPLES = `Plain teacher wording (write like this):
- "What does the cell membrane do?"
- "Fill each cup with 100 mL of water."
- "Which layer is the oldest? Explain how you know."
- "Uses two numbers from the table that support the claim."
- "Wear goggles."
Wording that reads as AI (never write like this):
- "Let's explore the fascinating world of cells!"
- "Imagine you are a scientist on a journey to discover how water moves."
- "The cell membrane plays a crucial role in keeping the cell healthy, balanced, and thriving."
- "Remember, every observation matters!"
- "It's not just a barrier, but a gatekeeper."`;

export const STYLE_RULES = `Rules for every field:
- Write like a middle school science teacher typing a handout fast: short, plain, direct sentences at a grade 6 to 8 reading level.
- No introduction, summary, encouragement, praise, hook or story voice. No "you will learn", no "great job", no "have fun".
- Ask the question directly. Do not explain the idea first and then ask about it, and do not answer your own question.
- No em dashes or en dashes (use a comma or a period), no emoji, no exclamation marks, no semicolons, no rhetorical questions.
- No lists of three adjectives or three parallel phrases added for rhythm. Two items, or the real full list, is fine.
- No "not just X but Y", no "it's not about X, it's about Y", no colon reveals such as "The answer: water".
- No bold labels, no markdown, no letters or numbers in front of choices or steps (the page adds them).
- Never write points, scores out of a number, due dates, deadlines or a count of questions. The teacher gives those in Canvas.
- Never use these words in any form: explore, discover, journey, essential, key (as in key role), dive, unlock, wonder, powerful, magic, mystery, secret.
- Use the exact science terms a teacher would use, and keep every fact correct.`;

export function firstDraftPrompt(req, { schema = loadSchema(), tells = loadTells() } = {}) {
  const branch = branchFor(schema, { type: req.type });
  const fields = describeFields(schema, branch).join('\n');
  const example = loadFixture(req.type);
  const typeName = { worksheet: 'worksheet / practice', lab: 'lab investigation', quiz: 'quiz / assessment', cer: 'CER (claim, evidence, reasoning) writing task' }[req.type];
  return `You write one middle school science assignment for a Montgomery County Public Schools (MCPS) teacher.
Return the assignment as one JSON object and nothing else: no code fence, no comment before or after.

The request: "${req.request}"
Type: ${typeName}
Topic: ${req.topic}

Copy these fields exactly as given:
- "type": ${JSON.stringify(req.type)}
- "grade": ${req.grade}
- "unit": ${JSON.stringify(req.unit)}
- "standard": ${JSON.stringify(req.standard)}
The unit covers: ${req.unitTopics.join('; ')}. Keep the assignment on the topic "${req.topic}" and on standard ${req.standard}.

You write fields only. The page template already prints the headings, the directions, the name/date/period line and the section labels, so do not write any of those.

The JSON fields (from the assignment schema; word and sentence caps are hard limits):
${fields}

${STYLE_RULES}

${PLAIN_EXAMPLES}

Every one of these AI tells is checked by a script and by a strict reviewer. Any hit sends the field back. Avoid all of them, and avoid anything else that sounds like a chatbot rather than a teacher:
${tellsText(tells)}

Here is a finished ${typeName} on a different topic, written by a teacher. Match its voice, length and shape (not its topic):
${JSON.stringify(example, null, 2)}

Now write the ${typeName} for "${req.topic}" as one JSON object.`;
}

// The rewrite prompt carries only the fields that were flagged, with what was
// found in each, plus any rule problems that are not tied to one text field.
export function rewritePrompt(req, flagged, general, { tells = loadTells() } = {}) {
  const fieldLines = flagged
    .map((f) => `- "${f.path}": ${JSON.stringify(f.text)}\n${f.problems.map((p) => `    problem: ${p}`).join('\n')}`)
    .join('\n');
  const generalText = general.length
    ? `\nThese problems are not tied to one text field. Fix them by also returning the corrected value for the field path named (a list or object is fine):\n${general.map((g) => `- ${g}`).join('\n')}\n`
    : '';
  return `You are fixing fields in a grade ${req.grade} science ${req.type} on "${req.topic}" for an MCPS teacher.
A script and a strict reviewer flagged the fields below. Rewrite each flagged field so it has none of the problems and keeps the same science meaning and the same job (a question stays a question, a step stays a step, an answer stays the matching answer).
${fieldLines ? `\nFlagged fields:\n${fieldLines}\n` : ''}${generalText}
${STYLE_RULES}

${PLAIN_EXAMPLES}

The full list of AI tells that are checked:
${tellsText(tells)}

Return one JSON object and nothing else, no code fence: {"fixes": {"<field path>": <new value>, ...}} with one entry for each field path above, using the same paths.`;
}
