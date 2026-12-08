// The driver with the AI replaced by shell stand-ins: no AI call, no network.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, existsSync, readFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ROOT, fixture } from './helpers.mjs';
import { parseRequest, RequestError } from '../lib/request.mjs';
import { draftPrompt, rewritePrompt, criticPrompt, setPath, getPath, CRITIC_SYSTEM } from '../lib/prompts.mjs';
import { parseJson } from '../lib/ai.mjs';
import { criticFindings } from '../scripts/generate.mjs';
import { loadTells } from '../lib/flag.mjs';

const FIVE = ['assignment.json', 'assignment.html', 'assignment.docx', 'answer-key.html', 'answer-key.docx'];

function gen(request, env) {
  const dir = mkdtempSync(join(tmpdir(), 'mcps-gen-'));
  const out = join(dir, 'out');
  const r = spawnSync('bash', [join(ROOT, 'scripts/generate.sh'), request, out], {
    cwd: ROOT,
    encoding: 'utf8',
    env: { ...process.env, ...env, PATH: process.env.PATH },
  });
  return { status: r.status, stdout: r.stdout, all: r.stdout + r.stderr, out, dir };
}

test('request parsing finds grade, type and unit', () => {
  const lab = parseRequest('grade 7 lab on cell membranes');
  assert.equal(lab.grade, 7);
  assert.equal(lab.type, 'lab');
  assert.equal(lab.unit.name, 'Cellular Structure and Processes');
  const ws = parseRequest('grade 6 worksheet on the water cycle');
  assert.equal(ws.type, 'worksheet');
  assert.equal(ws.unit.name, 'Atmospheric Phenomenon');
  const cer = parseRequest('grade 8 CER on why the Moon has phases');
  assert.equal(cer.type, 'cer');
  assert.equal(cer.unit.name, 'A Voyage through Space');
  assert.equal(parseRequest('7th grade quiz on natural selection').type, 'quiz');
  assert.equal(parseRequest('8th grade quiz on natural selection').grade, 8);
  assert.throws(() => parseRequest('grade 5 lab on magnets'), RequestError);
  assert.throws(() => parseRequest(''), RequestError);
});

test('the first-draft prompt carries the tells, the caps and a plain example', () => {
  const p = draftPrompt(parseRequest('grade 7 lab on cell membranes'));
  for (const t of loadTells()) assert.ok(p.includes(t.id), t.id);
  assert.match(p, /at most 45 words/);
  assert.ok(p.includes(fixture('lab').title));
  assert.match(p, /MS-LS1-2/);
});

test('the critic prompt uses the agent file and lists AI-written fields only', () => {
  assert.match(CRITIC_SYSTEM, /harsh/);
  const p = criticPrompt(fixture('cer'));
  assert.match(p, /answer_key\.claim: /);
  assert.doesNotMatch(p, /^standard: /m);
});

test('rewrite prompt sends only the flagged fields as fields to fix', () => {
  const a = fixture('worksheet');
  const p = rewritePrompt(a, [{ path: 'items[1].prompt', text: 'AI tell "delve"' }]);
  assert.match(p, /items\[1\]\.prompt\n {2}now: /);
  assert.doesNotMatch(p, /items\[0\]\.prompt\n {2}now/);
});

test('field paths can be read and set', () => {
  const a = fixture('lab');
  assert.equal(getPath(a, 'rubric[1].levels[2]'), a.rubric[1].levels[2]);
  assert.ok(setPath(a, 'steps[0]', 'Label the cups.'));
  assert.equal(a.steps[0], 'Label the cups.');
  assert.ok(!setPath(a, 'nope[3].x', 'y'));
});

test('JSON is pulled out of a fenced reply', () => {
  assert.deepEqual(parseJson('Here:\n```json\n{"a": 1}\n```'), { a: 1 });
  assert.deepEqual(parseJson('[]', 'array'), []);
});

test('critic findings that quote words not in the field are dropped', () => {
  const a = fixture('worksheet');
  const kept = criticFindings(a, [
    { field: 'items[0].prompt', quote: 'which layer is the oldest', tell: 'test' },
    { field: 'items[0].prompt', quote: 'words that are not there', tell: 'test' },
    { field: 'nope', quote: 'x', tell: 'test' },
  ]);
  assert.equal(kept.length, 1);
});

test('clean draft and empty critic: exit 0 and five files', () => {
  const r = gen('grade 7 lab on cell membranes', { MCPS_GENERATE_CMD: 'cat fixtures/lab.json', MCPS_CRITIC_CMD: 'echo []' });
  assert.equal(r.status, 0, r.all);
  for (const f of FIVE) assert.ok(existsSync(join(r.out, f)), f);
  assert.equal(r.stdout.trim().split('\n').length, 1);
  assert.match(r.stdout, /^wrote .*assignment\.json/);
});

test('a tell that never goes away: fail after 3 rounds, no files', () => {
  const a = fixture('worksheet');
  a.items[0].prompt = "Let's delve into rock layers. Which layer is oldest?";
  const dir = mkdtempSync(join(tmpdir(), 'mcps-bad-'));
  writeFileSync(join(dir, 'bad.json'), JSON.stringify(a));
  const calls = join(dir, 'calls');
  const r = gen("grade 6 worksheet on Earth's geologic past", {
    MCPS_GENERATE_CMD: `echo x >> '${calls}'; cat '${join(dir, 'bad.json')}'`,
    MCPS_CRITIC_CMD: 'echo []',
  });
  assert.notEqual(r.status, 0);
  assert.match(r.stdout, /failed: AI prose remained after 3 rounds/);
  assert.match(r.stdout, /items\[0\]\.prompt: "delve"/);
  assert.ok(!existsSync(r.out) || readdirSync(r.out).length === 0);
  // one draft and two rewrites
  assert.equal(readFileSync(calls, 'utf8').trim().split('\n').length, 3);
});

test('flagged fields are rewritten and the next round comes out clean', () => {
  const a = fixture('worksheet');
  a.items[2].prompt = 'Imagine a trilobite in layer D and a fern in layer B above it. Which lived first?';
  const dir = mkdtempSync(join(tmpdir(), 'mcps-fix-'));
  writeFileSync(join(dir, 'bad.json'), JSON.stringify(a));
  writeFileSync(join(dir, 'fix.json'), JSON.stringify({ 'items[2].prompt': 'A trilobite fossil is in layer D and a fern fossil is in layer B, above D. Which lived first?' }));
  // The stand-in writer gives the bad draft first, then a patch of only the flagged field.
  const cmd = `p=$(cat); if [ -f '${dir}/n' ]; then case "$p" in *'items[2].prompt'*) cat '${dir}/fix.json';; *) echo '{}';; esac; else touch '${dir}/n'; cat '${dir}/bad.json'; fi`;
  const r = gen("grade 6 worksheet on Earth's geologic past", { MCPS_GENERATE_CMD: cmd, MCPS_CRITIC_CMD: 'echo []' });
  assert.equal(r.status, 0, r.all);
  assert.match(r.all, /round 1: 1 problem/);
  assert.match(r.all, /round 2: clean/);
  const saved = JSON.parse(readFileSync(join(r.out, 'assignment.json'), 'utf8'));
  assert.doesNotMatch(saved.items[2].prompt, /Imagine/);
});

test('critic findings are sent back like flagger hits', () => {
  const dir = mkdtempSync(join(tmpdir(), 'mcps-crit-'));
  const finding = JSON.stringify([{ field: 'title', quote: 'Potato Cells', tell: 'test finding' }]);
  writeFileSync(join(dir, 'f.json'), finding);
  const r = gen('grade 7 lab on cell membranes', { MCPS_GENERATE_CMD: 'cat fixtures/lab.json', MCPS_CRITIC_CMD: `cat '${join(dir, 'f.json')}'` });
  assert.notEqual(r.status, 0);
  assert.match(r.stdout, /failed: AI prose remained after 3 rounds/);
  assert.match(r.stdout, /title: "Potato Cells" \(test finding\)/);
});

test('a request outside grades 6 to 8 is refused before any AI call', () => {
  const r = gen('grade 10 lab on cells', { MCPS_GENERATE_CMD: 'false', MCPS_CRITIC_CMD: 'false' });
  assert.notEqual(r.status, 0);
  assert.match(r.stdout, /error: grade 10/);
});
