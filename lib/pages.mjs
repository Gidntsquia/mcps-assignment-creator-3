// Builds the two printed pages of an assignment as a list of plain blocks.
// lib/html.mjs and lib/docx.mjs turn the same blocks into HTML and Word, so the
// two formats always hold the same content.
//
// Block kinds:
//   title {text}             subtitle {text}          nameline {}
//   directions {text}        h2 {text}                p {text, label?}
//   list {ordered, items}    question {n, prompt, choices?, lines}
//   lines {n}                table {head, rows, blank?, firstCol?}
//   box {rows: [[label, value]]}
import { readFileSync } from 'node:fs';
import { T } from './template.mjs';

const ROOT = new URL('../', import.meta.url);
const LETTERS = 'ABCDEFGH';

export function loadPolicy() {
  return JSON.parse(readFileSync(new URL('data/mcps-policy.json', ROOT), 'utf8'));
}

function nameline() {
  return { kind: 'nameline' };
}

function questions(items, lines = 3) {
  return items.map((it, i) => ({
    kind: 'question',
    n: i + 1,
    prompt: it.prompt,
    choices: it.choices,
    lines: it.choices ? 0 : lines,
  }));
}

// The letter of the choice an answer names, or '' when it cannot be told.
export function answerLetter(item) {
  if (!item.choices) return '';
  const a = item.answer.trim().toLowerCase();
  let best = -1;
  let bestLen = 0;
  item.choices.forEach((c, i) => {
    const t = c.trim().toLowerCase().replace(/[.]$/, '');
    if (a.startsWith(t) && t.length > bestLen) {
      best = i;
      bestLen = t.length;
    }
  });
  return best >= 0 ? LETTERS[best] : '';
}

export function studentPage(a) {
  const b = [{ kind: 'title', text: a.title }, nameline(), { kind: 'directions', text: T.directions[a.type] }];
  const L = T.labels;
  if (a.type === 'worksheet' || a.type === 'quiz') {
    b.push(...questions(a.items));
  } else if (a.type === 'lab') {
    if (a.scenario) b.push({ kind: 'h2', text: L.background }, { kind: 'p', text: a.scenario });
    b.push({ kind: 'h2', text: L.question }, { kind: 'p', text: a.question });
    b.push({ kind: 'h2', text: L.materials }, { kind: 'list', ordered: false, items: a.materials });
    b.push({ kind: 'h2', text: L.safety }, { kind: 'list', ordered: false, items: a.safety });
    b.push({ kind: 'h2', text: L.procedure }, { kind: 'list', ordered: true, items: a.steps });
    b.push(
      { kind: 'h2', text: L.dataTable },
      { kind: 'table', head: a.data_table.columns, rows: [], blank: a.data_table.rows },
    );
    b.push({ kind: 'h2', text: L.analysis }, ...questions(a.items, 4));
  } else if (a.type === 'cer') {
    b.push({ kind: 'h2', text: L.background }, { kind: 'p', text: a.scenario });
    b.push({ kind: 'h2', text: L.data }, { kind: 'table', head: a.data_table.columns, rows: a.data_table.rows });
    b.push({ kind: 'h2', text: L.question }, { kind: 'p', text: a.question });
    for (const [h, hint, n] of [
      [L.claim, L.claimHint, 2],
      [L.evidence, L.evidenceHint, 5],
      [L.reasoning, L.reasoningHint, 5],
    ]) {
      b.push({ kind: 'h2', text: h }, { kind: 'hint', text: hint }, { kind: 'lines', n });
    }
  }
  return b;
}

export function teacherBox(a, policy = loadPolicy()) {
  const category = policy.category_by_type?.[a.type] || '';
  let time = `${a.estimated_minutes} ${T.box.minutes}`;
  const limit = policy.homework_minutes_limit;
  if (typeof limit === 'number' && a.type === 'worksheet' && a.estimated_minutes > limit) {
    time += ` (${T.box.overLimit} ${limit} ${T.box.minutes})`;
  }
  return {
    kind: 'box',
    rows: [
      [T.box.category, category],
      [T.box.time, time],
      [T.box.unit, a.unit],
      [T.box.standard, a.standard],
      [T.box.grade, String(a.grade)],
    ],
  };
}

function rubric(a) {
  return [
    { kind: 'h2', text: T.labels.rubric },
    {
      kind: 'table',
      head: T.rubricHead,
      rows: a.rubric.map((r) => [r.criterion, r.meets, r.partly, r.not_yet]),
      firstCol: true,
    },
  ];
}

function answerList(items) {
  return items.map((it, i) => {
    const letter = answerLetter(it);
    return { kind: 'answer', n: i + 1, prompt: it.prompt, letter, text: it.answer };
  });
}

export function teacherPage(a, policy = loadPolicy()) {
  const L = T.labels;
  const b = [
    { kind: 'title', text: a.title },
    { kind: 'subtitle', text: T.answerKey },
    teacherBox(a, policy),
  ];
  if (a.type === 'worksheet' || a.type === 'quiz') {
    b.push({ kind: 'h2', text: L.answers }, ...answerList(a.items));
  } else if (a.type === 'lab') {
    b.push({ kind: 'h2', text: L.question }, { kind: 'p', text: a.question });
    b.push({ kind: 'h2', text: L.analysisAnswers }, ...answerList(a.items));
  } else if (a.type === 'cer') {
    b.push({ kind: 'h2', text: L.question }, { kind: 'p', text: a.question });
    b.push(
      { kind: 'h2', text: L.sampleCer },
      { kind: 'p', label: `${L.sampleClaim}:`, text: a.answer_key.claim },
      { kind: 'p', label: `${L.sampleEvidence}:`, text: a.answer_key.evidence },
      { kind: 'p', label: `${L.sampleReasoning}:`, text: a.answer_key.reasoning },
    );
  }
  if (a.rubric) b.push(...rubric(a));
  return b;
}
