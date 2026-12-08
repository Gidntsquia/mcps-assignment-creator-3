import { test } from 'node:test';
import assert from 'node:assert/strict';
import { flag, flagText } from '../lib/flag.mjs';
import { data, fixture, run, TYPES } from './helpers.mjs';

for (const t of TYPES) {
  test(`fixture ${t} has no AI tells`, () => {
    assert.deepEqual(flag(fixture(t)), []);
    assert.equal(run('flag.mjs', fixture(t)).status, 0);
  });
}

test("'Let's delve into this fascinating topic' is flagged and names delve", () => {
  const a = fixture('worksheet');
  a.items[3].prompt += " Let's delve into this fascinating topic.";
  const r = run('flag.mjs', a);
  assert.notEqual(r.status, 0);
  assert.match(r.out, /items\[3\]\.prompt: "delve"/);
  assert.match(r.out, /fascinating/);
});

test('every tell example is caught when placed in an assignment', () => {
  for (const t of data('ai-tells.json')) {
    const a = fixture('quiz');
    a.items[1].answer = t.example;
    const hits = flag(a);
    assert.ok(hits.some((h) => h.tell === t.id && h.path === 'items[1].answer'), t.id);
  }
});

test('curly apostrophes and capital letters do not hide a tell', () => {
  assert.ok(flagText('LET’S EXPLORE the cell').some((h) => h.tell === 'lets-explore'));
  assert.ok(flagText('Delving deeper').some((h) => h.tell === 'delve'));
});

test('plain science wording is not flagged', () => {
  const plain = [
    'List the producers, consumers, and decomposers in the food web.',
    'Describe boiling, melting, and freezing in terms of particle motion.',
    'Use MS-LS1-2 and pages 12-14 of your notes.',
    'Explore how the mass changed, then record it.',
    'The key on the map shows rock types.',
    'Which cell part controls what enters and leaves the cell?',
    'Earth is not round in every place; it bulges at the equator.',
  ];
  for (const s of plain) assert.deepEqual(flagText(s), [], s);
});

test('each hit names its field path, the matched words and the tell', () => {
  const a = fixture('cer');
  a.rubric[0].levels[0] = 'A crucial claim — stated clearly.';
  const hits = flag(a);
  assert.deepEqual(hits.map((h) => [h.path, h.match, h.tell]), [
    ['rubric[0].levels[0]', 'crucial', 'crucial'],
    ['rubric[0].levels[0]', '—', 'em-dash'],
  ]);
});

test('an emoji in a rubric cell is flagged with the cell path', () => {
  const a = fixture('quiz');
  a.rubric[0].levels[1] = 'Finds the net force \u{1F680}';
  assert.ok(flag(a).some((h) => h.path === 'rubric[0].levels[1]' && h.tell === 'emoji'));
});
