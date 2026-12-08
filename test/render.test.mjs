import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, existsSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { flag, flagText } from '../lib/flag.mjs';
import { allTemplateText } from '../lib/template.mjs';
import { unzip } from '../lib/zip.mjs';
import { renderAll } from '../lib/render.mjs';
import { answerLetter } from '../lib/pages.mjs';
import { ROOT, TYPES, fixture } from './helpers.mjs';

function render(a) {
  const dir = mkdtempSync(join(tmpdir(), 'mcps-render-'));
  const file = join(dir, 'a.json');
  writeFileSync(file, JSON.stringify(a));
  const out = join(dir, 'out');
  const r = spawnSync(process.execPath, [join(ROOT, 'scripts/render.mjs'), file, out], { encoding: 'utf8' });
  return { status: r.status, out: r.stdout + r.stderr, dir: out };
}

const read = (dir, f) => readFileSync(join(dir, f), 'utf8');
const docText = (buf) =>
  unzip(buf)
    .get('word/document.xml')
    .toString('utf8')
    .replace(/<w:tab\/>/g, '\t')
    .replace(/<\/w:p>/g, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"');
const htmlText = (s) => s.replace(/<style>[\s\S]*?<\/style>/, '').replace(/<[^>]+>/g, ' ');

test('the fixed template wording passes the flagger', () => {
  for (const s of allTemplateText()) assert.deepEqual(flagText(s), [], s);
});

for (const t of TYPES) {
  test(`${t}: render writes four files and each .docx is a valid zip with word/document.xml`, () => {
    const r = render(fixture(t));
    assert.equal(r.status, 0, r.out);
    for (const f of ['assignment.html', 'assignment.docx', 'answer-key.html', 'answer-key.docx']) {
      assert.ok(existsSync(join(r.dir, f)), f);
    }
    for (const f of ['assignment.docx', 'answer-key.docx']) {
      const parts = unzip(readFileSync(join(r.dir, f)));
      for (const p of ['[Content_Types].xml', '_rels/.rels', 'word/document.xml', 'word/styles.xml']) assert.ok(parts.has(p), `${f} ${p}`);
      const xml = parts.get('word/document.xml').toString('utf8');
      assert.match(xml, /^<\?xml/);
      assert.match(xml, /<\/w:document>$/);
    }
  });

  test(`${t}: student sheet has title and name/date/period line, no answers, points or due date`, () => {
    const a = fixture(t);
    const r = render(a);
    const html = read(r.dir, 'assignment.html');
    const doc = docText(readFileSync(join(r.dir, 'assignment.docx')));
    for (const text of [htmlText(html), doc]) {
      assert.ok(text.includes(a.title));
      assert.match(text, /Name:/);
      assert.match(text, /Date:/);
      assert.match(text, /Period:/);
      assert.doesNotMatch(text, /due date|deadline|\d+ *(points?|pts)\b/i);
      assert.doesNotMatch(text, /Grading category|Answer Key|Rubric/);
      for (const it of a.items || []) assert.ok(!text.includes(it.answer), `answer shown: ${it.answer}`);
      if (a.answer_key) for (const v of Object.values(a.answer_key)) assert.ok(!text.includes(v));
      if (a.rubric) for (const row of a.rubric) for (const c of row.levels) assert.ok(!text.includes(c), c);
    }
  });

  test(`${t}: teacher page has the fixed box, the answers and the rubric`, () => {
    const a = fixture(t);
    const r = render(a);
    const html = htmlText(read(r.dir, 'answer-key.html'));
    const doc = docText(readFileSync(join(r.dir, 'answer-key.docx')));
    const policy = JSON.parse(readFileSync(join(ROOT, 'data/mcps-policy.json'), 'utf8'));
    for (const text of [html, doc]) {
      assert.ok(text.includes('Grading category:'));
      assert.ok(text.includes(policy.category_by_type[t]));
      assert.match(text, new RegExp(`Estimated time: *(<[^>]+>|\\s)*${a.estimated_minutes} minutes`));
      assert.ok(text.includes('Unit:') && text.includes(a.unit.replace(/&/g, '&')));
      assert.ok(text.includes(`Standard:`) && text.includes(a.standard));
      for (const it of a.items || []) assert.ok(text.includes(it.answer), it.answer);
      if (a.answer_key) for (const v of Object.values(a.answer_key)) assert.ok(text.includes(v));
      if (a.rubric) for (const row of a.rubric) for (const c of [row.criterion, ...row.levels]) assert.ok(text.includes(c), c);
    }
  });
}

test('lab sheet has its sections in order and an empty data table with the right rows', () => {
  const a = fixture('lab');
  const html = renderAll(a)['assignment.html'];
  const order = ['Question', 'Materials', 'Safety', 'Procedure', 'Data Table', 'Analysis Questions'].map((h) => html.indexOf(`<h2>${h}</h2>`));
  assert.ok(order.every((i) => i > 0), order.join());
  assert.deepEqual([...order].sort((x, y) => x - y), order);
  assert.match(html, /<ol>(<li>[^<]+<\/li>){7}<\/ol>/);
  assert.equal((html.match(/<tbody>(.*?)<\/tbody>/s)[1].match(/<tr><td class="blank">/g) || []).length, a.data_table.rows);
  for (const c of a.data_table.columns) assert.ok(html.includes(`<th>${c}</th>`));
});

test('CER teacher page: box, then sample claim/evidence/reasoning, then a rubric table with a row per part', () => {
  const html = renderAll(fixture('cer'))['answer-key.html'];
  const box = html.indexOf('Grading category:');
  const claim = html.indexOf('Sample claim:');
  const evidence = html.indexOf('Sample evidence:');
  const reasoning = html.indexOf('Sample reasoning:');
  const rubric = html.indexOf('<h2>Rubric</h2>');
  assert.ok(box > 0 && box < claim && claim < evidence && evidence < reasoning && reasoning < rubric);
  const table = html.slice(rubric);
  assert.match(table, /<th>Criterion<\/th><th>Meets<\/th><th>Partly meets<\/th><th>Not yet<\/th>/);
  for (const row of ['Claim', 'Evidence', 'Reasoning']) assert.match(table, new RegExp(`<td class="first">${row}</td>`));
});

test('pages print black on white at letter size, each page starting fresh', () => {
  const html = renderAll(fixture('worksheet'))['assignment.html'];
  assert.match(html, /@page \{ size: letter/);
  assert.match(html, /color: #000/);
  assert.match(html, /background: #fff/);
  assert.match(html, /page-break-before: always/);
});

test('multiple choice answers get their letter on the key', () => {
  assert.equal(answerLetter({ choices: ['A thing', 'It stays still'], answer: 'It stays still. Forces balance.' }), 'B');
  assert.equal(answerLetter({ answer: 'x' }), '');
  const html = renderAll(fixture('quiz'))['answer-key.html'];
  assert.match(html, /<b>A\.<\/b> It stays still/);
});

test('text is escaped in HTML and Word', () => {
  const a = fixture('worksheet');
  a.items[0].prompt = 'Is 3 < 5 & 7 > 2 "true"?';
  const files = renderAll(a);
  assert.ok(files['assignment.html'].includes('Is 3 &lt; 5 &amp; 7 &gt; 2 &quot;true&quot;?'));
  assert.ok(docText(files['assignment.docx']).includes('Is 3 < 5 & 7 > 2 "true"?'));
});

test('render refuses a file that does not fit the schema and writes nothing', () => {
  const a = fixture('lab');
  delete a.steps;
  const r = render(a);
  assert.notEqual(r.status, 0);
  assert.match(r.out, /steps: is required/);
  assert.ok(!existsSync(r.dir));
});

test('a hand edit over a word cap still renders, with a warning', () => {
  const a = fixture('worksheet');
  a.items[0].prompt += ' ' + Array(50).fill('more').join(' ');
  const r = render(a);
  assert.equal(r.status, 0, r.out);
  assert.match(r.out, /warning: items\[0\]\.prompt: has \d+ words/);
});

test('rendered fixtures contain no AI tells in any text a reader sees', () => {
  for (const t of TYPES) {
    const files = renderAll(fixture(t));
    const text = htmlText(files['assignment.html']) + htmlText(files['answer-key.html']);
    assert.deepEqual(flag({ text }), [], t);
  }
});

test('raw teacher HTML reads "Estimated time: N minutes" with no tag in between', () => {
  for (const t of TYPES) {
    const html = renderAll(fixture(t))['answer-key.html'];
    assert.match(html, /Estimated time: *[0-9]+ min/);
    assert.match(html, /Grading category:/);
    assert.match(html, /MS-(PS|LS|ESS|ETS)[0-9]-[0-9]+/);
  }
});

test('render refuses a field with points or a due date and writes nothing', () => {
  const dir = mkdtempSync(join(tmpdir(), 'mcps-'));
  const a = fixture('worksheet');
  a.items[0].prompt = '(5 points) Which layer is oldest? Due date is Friday.';
  writeFileSync(join(dir, 'w.json'), JSON.stringify(a));
  const r = spawnSync('node', [join(ROOT, 'scripts/render.mjs'), join(dir, 'w.json'), join(dir, 'out')], { encoding: 'utf8' });
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /items\[0\]\.prompt/);
  assert.ok(!existsSync(join(dir, 'out')));
});

test('a hand-edited lab with 6 rows and no scenario prints 6 empty rows and no Background', () => {
  const a = fixture('lab');
  delete a.scenario;
  a.data_table.rows = 6;
  const html = renderAll(a)['assignment.html'].toString();
  assert.ok(!html.includes('>Background<'));
  const body = html.match(/<tbody>(.*?)<\/tbody>/s)[1];
  const rows = body.match(/<tr>(.*?)<\/tr>/gs);
  assert.equal(rows.length, 6);
  assert.ok(rows.every((r) => r.replace(/<[^>]+>/g, '').trim() === ''));
});
