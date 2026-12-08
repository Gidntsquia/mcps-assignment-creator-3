import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validate } from '../lib/validate.mjs';
import { countSentences, countWords } from '../lib/text.mjs';
import { fixture, run, words, TYPES } from './helpers.mjs';

const paths = (errs) => errs.map((e) => e.path);

test('counting words and sentences', () => {
  assert.equal(countWords('  one two\nthree  '), 3);
  assert.equal(countSentences('One. Two? Three!'), 3);
  assert.equal(countSentences('No end mark'), 1);
  assert.equal(countSentences('Use 2.5 g, e.g. salt. Then stir'), 2);
});

for (const t of TYPES) {
  test(`fixture ${t} is valid`, () => {
    assert.deepEqual(validate(fixture(t)), []);
    const r = run('validate.mjs', fixture(t));
    assert.equal(r.status, 0, r.out);
  });
}

const caps = [
  ['question or prompt', 'worksheet', (a) => a.items[0], 'prompt', 45],
  ['answer choice', 'worksheet', (a) => a.items[0].choices, 1, 20],
  ['answer-key entry', 'worksheet', (a) => a.items[1], 'answer', 40],
  ['lab step', 'lab', (a) => a.steps, 0, 30],
  ['rubric cell', 'lab', (a) => a.rubric[0].levels, 0, 25],
  ['scenario', 'cer', (a) => a, 'scenario', 40],
  ['CER key', 'cer', (a) => a.answer_key, 'claim', 40],
];
for (const [label, type, get, key, cap] of caps) {
  test(`${label}: ${cap} words pass, ${cap + 1} fail`, () => {
    const a = fixture(type);
    get(a)[key] = words(cap);
    if (type === 'worksheet' && key === 1) a.items[0].answer = get(a)[key];
    assert.deepEqual(validate(a), [], `${cap} words`);
    get(a)[key] = words(cap + 1);
    if (type === 'worksheet' && key === 1) a.items[0].answer = get(a)[key];
    const errs = validate(a);
    assert.ok(errs.some((e) => /words/.test(e.message)), JSON.stringify(errs));
  });
}

test('a field with 60 extra words is rejected by the command line', () => {
  const a = fixture('worksheet');
  a.items[2].prompt += ' ' + words(60, 'extra');
  const r = run('validate.mjs', a);
  assert.notEqual(r.status, 0);
  assert.match(r.out, /items\[2\]\.prompt: has \d+ words/);
});

test('more than 3 sentences in a field is rejected', () => {
  const a = fixture('quiz');
  a.items[0].prompt = 'One. Two. Three. Four?';
  assert.ok(validate(a).some((e) => e.path === 'items[0].prompt' && /sentences/.test(e.message)));
  a.items[0].prompt = 'One. Two. Three?';
  assert.deepEqual(validate(a), []);
});

test('a title is one short line', () => {
  const a = fixture('quiz');
  a.title = 'Forces. Motion.';
  assert.deepEqual(paths(validate(a)), ['title']);
});

test('points, due dates and other unknown fields are rejected', () => {
  const a = fixture('worksheet');
  a.points = 20;
  a.due_date = '2026-12-10';
  a.items[0].points = 2;
  a.introduction = 'Read this first.';
  assert.deepEqual(paths(validate(a)).sort(), ['due_date', 'introduction', 'items[0].points', 'points']);
});

test('missing required fields are named', () => {
  const a = fixture('lab');
  delete a.steps;
  delete a.rubric[1].levels;
  assert.deepEqual(paths(validate(a)).sort(), ['rubric[1].levels', 'steps']);
});

test('an unknown type is rejected', () => {
  const a = fixture('worksheet');
  a.type = 'essay';
  const errs = validate(a);
  assert.equal(errs[0].path, 'type');
  assert.match(errs[0].message, /worksheet, lab, quiz, cer/);
});

test('a lab without a rubric is rejected; a worksheet with a rubric is rejected', () => {
  const lab = fixture('lab');
  delete lab.rubric;
  assert.deepEqual(paths(validate(lab)), ['rubric']);
  const ws = fixture('worksheet');
  ws.rubric = fixture('lab').rubric;
  assert.deepEqual(paths(validate(ws)), ['rubric']);
});

test('only labs and CER tasks have a scenario', () => {
  const q = fixture('quiz');
  q.scenario = 'A cart rolls down a ramp.';
  assert.deepEqual(paths(validate(q)), ['scenario']);
});

test('grade, unit and standard must match the curriculum', () => {
  const a = fixture('lab');
  a.grade = 9;
  assert.ok(paths(validate(a)).includes('grade'));
  const b = fixture('lab');
  b.unit = 'Cell Stuff';
  assert.deepEqual(paths(validate(b)), ['unit']);
  const c = fixture('lab');
  c.standard = 'MS-PS2-2';
  assert.deepEqual(paths(validate(c)), ['standard']);
  const d = fixture('lab');
  d.standard = 'HS-LS1-2';
  assert.ok(paths(validate(d)).includes('standard'));
});

test('CER table rows must match the columns', () => {
  const a = fixture('cer');
  a.data_table.rows[1].push('extra');
  assert.deepEqual(paths(validate(a)), ['data_table.rows[1]']);
});

test('a multiple-choice answer must start with one of the choices', () => {
  const a = fixture('quiz');
  a.items[0].answer = 'B';
  assert.deepEqual(paths(validate(a)), ['items[0].answer']);
});

test('wrong value types are rejected', () => {
  const a = fixture('worksheet');
  a.grade = '6';
  a.items[0].choices = 'A or B';
  assert.deepEqual(paths(validate(a)).sort(), ['grade', 'items[0].choices']);
});

test('the command line rejects broken JSON and a top-level array', () => {
  assert.notEqual(run('validate.mjs', '{not json').status, 0);
  assert.notEqual(run('validate.mjs', '[]').status, 0);
});

test('a field that names points, a due date or a deadline is rejected with its path', () => {
  const a = fixture('worksheet');
  a.items[0].prompt = '(5 points) Which layer is oldest? Due date is Friday.';
  assert.deepEqual(paths(validate(a)), ['items[0].prompt']);
});

test('each cap is exact: one word over fails and names the field, at the cap passes', () => {
  const w = (n) => Array(n).fill('rock').join(' ');
  const cases = [
    ['lab', (a, v) => (a.steps[1] = v), 'steps[1]', 30],
    ['quiz', (a, v) => (a.items[0].choices[1] = v), 'items[0].choices[1]', 20],
    ['quiz', (a, v) => (a.rubric[1].levels[2] = v), 'rubric[1].levels[2]', 25],
    ['cer', (a, v) => (a.scenario = v), 'scenario', 40],
    ['cer', (a, v) => (a.answer_key.evidence = v), 'answer_key.evidence', 40],
    ['worksheet', (a, v) => (a.items[2].prompt = v), 'items[2].prompt', 45],
  ];
  for (const [t, set, path, cap] of cases) {
    const over = fixture(t);
    set(over, w(cap + 1));
    assert.deepEqual(paths(validate(over)), [path], `${path} at ${cap + 1}`);
    const at = fixture(t);
    set(at, w(cap));
    assert.deepEqual(validate(at), [], `${path} at ${cap}`);
  }
});

test('a rubric row needs exactly three levels: meets, partly meets, not yet', () => {
  const short = fixture('quiz');
  short.rubric[0].levels.pop();
  assert.deepEqual(paths(validate(short)), ['rubric[0].levels']);
  const long = fixture('quiz');
  long.rubric[0].levels.push('Extra level.');
  assert.deepEqual(paths(validate(long)), ['rubric[0].levels']);
});
