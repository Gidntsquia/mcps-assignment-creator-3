// The driver, scripts/generate.sh, run with the AI replaced by the two test
// variables. No AI call and no network.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync, existsSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ROOT, fixture } from './helpers.mjs';
import { draftPrompt, rewritePrompt, applyFields, aiCommand, criticFindings } from '../lib/generate.mjs';
import { parseRequest } from '../lib/request.mjs';

const FILES = ['assignment.json', 'assignment.html', 'assignment.docx', 'answer-key.html', 'answer-key.docx'];

function tmp() {
  return mkdtempSync(join(tmpdir(), 'mcps-gen-'));
}

function gen(request, outdir, env) {
  const r = spawnSync('bash', [join(ROOT, 'scripts/generate.sh'), request, outdir], {
    cwd: ROOT,
    encoding: 'utf8',
    env: { ...process.env, ...env },
  });
  return { status: r.status, out: r.stdout, err: r.stderr, all: r.stdout + r.stderr };
}

// A fake writer that prints file 1 on the first call, file 2 on the next, and
// keeps every prompt it was sent.
function sequence(dir, ...outputs) {
  outputs.forEach((o, i) => writeFileSync(join(dir, `out${i + 1}.json`), typeof o === 'string' ? o : JSON.stringify(o)));
  writeFileSync(join(dir, 'n'), '0');
  const script = join(dir, 'fake.sh');
  writeFileSync(
    script,
    `n=$(($(cat "${dir}/n") + 1)); echo $n > "${dir}/n"; cat > "${dir}/prompt$n.txt"\n` +
      `f="${dir}/out$n.json"; [ -f "$f" ] || f="${dir}/out${outputs.length}.json"; cat "$f"\n`,
  );
  return `bash ${script}`;
}

function withDelve(a) {
  const b = structuredClone(a);
  b.items[0].prompt += " Let's delve into this fascinating topic.";
  return b;
}

test('clean draft and clean critic: exit 0, five files, one line naming them', () => {
  const out = join(tmp(), 'ok');
  const r = gen('grade 7 lab on cell membranes', out, { MCPS_GENERATE_CMD: 'cat fixtures/lab.json', MCPS_CRITIC_CMD: 'echo []' });
  assert.equal(r.status, 0, r.all);
  for (const f of FILES) assert.ok(existsSync(join(out, f)), f);
  const lines = r.out.trim().split('\n');
  assert.equal(lines.length, 1, r.out);
  for (const f of FILES) assert.ok(lines[0].includes(f), lines[0]);
  const saved = JSON.parse(readFileSync(join(out, 'assignment.json'), 'utf8'));
  assert.equal(saved.unit, 'Cellular Structure and Processes');
  assert.equal(saved.standard, 'MS-LS1-2');
});

test('the driver sets grade, unit and standard from the request, not from the AI', () => {
  const out = join(tmp(), 'ok');
  const r = gen('grade 6 worksheet on the water cycle', out, { MCPS_GENERATE_CMD: 'cat fixtures/worksheet.json', MCPS_CRITIC_CMD: 'echo []' });
  assert.equal(r.status, 0, r.all);
  const saved = JSON.parse(readFileSync(join(out, 'assignment.json'), 'utf8'));
  assert.equal(saved.grade, 6);
  assert.equal(saved.unit, 'Atmospheric Phenomenon');
  assert.equal(saved.standard, 'MS-ESS2-4');
});

test('every round flagged: stops after 3 rounds, prints the failure line and the tells, writes nothing', () => {
  const dir = tmp();
  const cmd = sequence(dir, withDelve(fixture('worksheet')));
  const out = join(dir, 'fail');
  const r = gen('grade 6 worksheet on weather', out, { MCPS_GENERATE_CMD: cmd, MCPS_CRITIC_CMD: 'echo []' });
  assert.notEqual(r.status, 0);
  assert.match(r.all, /failed: AI prose remained after 3 rounds/);
  assert.match(r.all, /items\[0\]\.prompt/);
  assert.match(r.all, /delve/i);
  assert.equal(readFileSync(join(dir, 'n'), 'utf8').trim(), '3', 'one draft and two rewrites');
  assert.ok(!existsSync(out) || readdirSync(out).length === 0);
});

test('a flagged draft is fixed by a rewrite that gets only the flagged field and its findings', () => {
  const dir = tmp();
  const bad = withDelve(fixture('worksheet'));
  const fix = { fields: { 'items[0].prompt': fixture('worksheet').items[0].prompt } };
  const cmd = sequence(dir, bad, fix);
  const out = join(dir, 'ok');
  const r = gen('grade 6 worksheet on rock layers', out, { MCPS_GENERATE_CMD: cmd, MCPS_CRITIC_CMD: 'echo []' });
  assert.equal(r.status, 0, r.all);
  const p2 = readFileSync(join(dir, 'prompt2.txt'), 'utf8');
  assert.match(p2, /items\[0\]\.prompt/);
  assert.match(p2, /delve/);
  assert.ok(!p2.includes(bad.items[3].prompt), 'clean fields are not sent back');
  const saved = JSON.parse(readFileSync(join(out, 'assignment.json'), 'utf8'));
  assert.equal(saved.items[0].prompt, fixture('worksheet').items[0].prompt);
});

test('a critic finding sends that field back for a rewrite; the next clean critic lets it through', () => {
  const dir = tmp();
  const a = fixture('cer');
  const fixed = structuredClone(a);
  fixed.question = 'Do more wolves mean fewer moose on Isle Royale?';
  const cmd = sequence(dir, a, { fields: { question: fixed.question } });
  writeFileSync(join(dir, 'c'), '0');
  const finding = JSON.stringify([{ path: 'question', quote: 'How does the number of wolves', tell: 'test finding' }]);
  writeFileSync(join(dir, 'critic1.json'), finding);
  const critic = `n=$(($(cat "${dir}/c") + 1)); echo $n > "${dir}/c"; cat > "${dir}/critic-in$n.txt"; if [ $n = 1 ]; then cat "${dir}/critic1.json"; else echo '[]'; fi`;
  const out = join(dir, 'ok');
  const r = gen('grade 7 CER on predator and prey', out, { MCPS_GENERATE_CMD: cmd, MCPS_CRITIC_CMD: critic });
  assert.equal(r.status, 0, r.all);
  assert.match(readFileSync(join(dir, 'prompt2.txt'), 'utf8'), /test finding/);
  assert.match(readFileSync(join(dir, 'critic-in1.txt'), 'utf8'), /Isle Royale/);
  assert.equal(JSON.parse(readFileSync(join(out, 'assignment.json'), 'utf8')).question, fixed.question);
});

test('a critic that keeps finding prose fails the run after 3 rounds with its findings listed', () => {
  const dir = tmp();
  const out = join(dir, 'fail');
  const critic = `cat >/dev/null; echo '[{"path":"title","quote":"Potato","tell":"made-up tell for the test"}]'`;
  const r = gen('grade 7 lab on cell membranes', out, { MCPS_GENERATE_CMD: 'cat fixtures/lab.json', MCPS_CRITIC_CMD: critic });
  assert.notEqual(r.status, 0);
  assert.match(r.all, /failed: AI prose remained after 3 rounds/);
  assert.match(r.all, /title: "Potato" \(made-up tell for the test\)/);
  assert.ok(!existsSync(out));
});

test('a draft that is not JSON counts as a flagged round, not a crash', () => {
  const dir = tmp();
  const cmd = sequence(dir, 'Sure! Here is your assignment.', fixture('quiz'));
  const out = join(dir, 'ok');
  const r = gen('grade 8 quiz on chemical reactions', out, { MCPS_GENERATE_CMD: cmd, MCPS_CRITIC_CMD: 'echo []' });
  assert.equal(r.status, 0, r.all);
  assert.match(readFileSync(join(dir, 'prompt2.txt'), 'utf8'), /whole assignment/i);
});

test('a JSON answer wrapped in a code fence is read', () => {
  const dir = tmp();
  const cmd = sequence(dir, '```json\n' + JSON.stringify(fixture('lab')) + '\n```');
  const r = gen('grade 7 lab on cell membranes', join(dir, 'ok'), { MCPS_GENERATE_CMD: cmd, MCPS_CRITIC_CMD: 'echo []' });
  assert.equal(r.status, 0, r.all);
});

test('a bad request is refused before any AI call', () => {
  const dir = tmp();
  const r = gen('grade 11 essay on poetry', join(dir, 'x'), { MCPS_GENERATE_CMD: `touch ${dir}/called; cat fixtures/lab.json`, MCPS_CRITIC_CMD: 'echo []' });
  assert.notEqual(r.status, 0);
  assert.match(r.all, /^error: /m);
  assert.ok(!existsSync(join(dir, 'called')));
});

test('usage line when arguments are missing', () => {
  const r = gen('', '', {});
  assert.notEqual(r.status, 0);
  assert.match(r.all, /usage:/);
});

test('MCPS_AI=gemini names the unbuilt adapter seam instead of calling anything', () => {
  const r = gen('grade 7 lab on cell membranes', join(tmp(), 'x'), { MCPS_AI: 'gemini', MCPS_GENERATE_CMD: '', MCPS_CRITIC_CMD: '' });
  assert.notEqual(r.status, 0);
  assert.match(r.all, /Gemini adapter is not built/);
});

test('the default adapter is claude -p with no tools, and the test variables replace it', () => {
  const env = { ...process.env };
  delete env.MCPS_GENERATE_CMD;
  delete env.MCPS_CRITIC_CMD;
  delete env.MCPS_AI;
  const w = aiCommand('write', env);
  assert.equal(w.cmd, 'claude');
  assert.ok(w.args.includes('-p'));
  assert.ok(w.args.includes('--tools'));
  assert.ok(!JSON.stringify(w).match(/api[_-]?key/i));
  const c = aiCommand('critic', env, 'SYSTEM');
  assert.ok(c.args.includes('-p'));
  assert.ok(c.args.includes('SYSTEM'));
  assert.deepEqual(aiCommand('write', { MCPS_GENERATE_CMD: 'cat x' }), { shell: 'cat x' });
  assert.deepEqual(aiCommand('critic', { MCPS_CRITIC_CMD: 'echo []' }), { shell: 'echo []' });
});

test('the first-draft prompt carries the tells, the caps, a plain example and the request', () => {
  const req = parseRequest('grade 7 lab on cell membranes');
  const p = draftPrompt(req);
  for (const s of ['delve', 'fascinating', 'Imagine', 'em dash', '45 words', '30 words', 'Cellular Structure and Processes', 'MS-LS1-2', 'cell membranes', 'Potato Cells in Salt Water']) {
    assert.ok(p.includes(s), `prompt lacks ${s}`);
  }
  assert.match(p, /JSON/);
  assert.match(p, /no points|points/i);
});

test('the rewrite prompt lists each flagged field with its text, cap and findings only', () => {
  const a = withDelve(fixture('worksheet'));
  const p = rewritePrompt(a, [{ path: 'items[0].prompt', quote: 'delve', tell: 'delve' }]);
  assert.match(p, /items\[0\]\.prompt/);
  assert.match(p, /45 words/);
  assert.ok(!p.includes(a.items[1].prompt));
  assert.match(p, /"fields"/);
});

test('applyFields sets only paths that already hold text', () => {
  const a = fixture('cer');
  const b = applyFields(a, { 'rubric[0].levels[1]': 'New cell.', 'answer_key.claim': 'New claim.', 'nope[3].x': 'ignored', grade: 'ignored' });
  assert.equal(b.rubric[0].levels[1], 'New cell.');
  assert.equal(b.answer_key.claim, 'New claim.');
  assert.equal(b.grade, a.grade);
  assert.equal(b.nope, undefined);
  assert.equal(a.answer_key.claim, fixture('cer').answer_key.claim, 'input untouched');
});

test('no critic finding is dropped: unquoted or misplaced findings are kept and sent back', () => {
  const a = fixture('lab');
  const raw =
    'Here you go:\n[{"path":"title","quote":"potato cells","tell":"x"},' +
    '{"path":"title","quote":"not there","tell":"y"},' +
    '{"path":"missing","quote":"potato cells","tell":"z"},' +
    '{"path":"missing","quote":"","tell":"w"},' +
    '{"path":"title","tell":"v"},' +
    '"a bare string finding"]';
  const f = criticFindings(raw, a);
  assert.equal(f.length, 6, JSON.stringify(f));
  assert.deepEqual(f.map((x) => x.path), ['title', 'title', 'title', '(whole)', 'title', '(whole)']);
  assert.equal(f[0].tell, 'x');
  assert.match(f[1].tell, /^y/);
  assert.match(f[1].tell, /not found word for word/);
  assert.match(f[3].tell, /w/);
  assert.match(f[5].tell, /a bare string finding/);
  assert.deepEqual(criticFindings('[]', a), []);
  assert.throws(() => criticFindings('no json here', a), /critic/i);
});

test('a critic finding without a matching quote is not ignored: the run does not pass as clean', () => {
  const dir = tmp();
  const out = join(dir, 'fail');
  const critic = `cat >/dev/null; echo '[{"path":"title","quote":"words that are not in the field","tell":"unquoted tell for the test"},{"path":"nowhere","tell":"pathless tell for the test"}]'`;
  const r = gen('grade 7 lab on cell membranes', out, { MCPS_GENERATE_CMD: 'cat fixtures/lab.json', MCPS_CRITIC_CMD: critic });
  assert.notEqual(r.status, 0, r.all);
  assert.match(r.all, /failed: AI prose remained after 3 rounds/);
  assert.match(r.all, /unquoted tell for the test/);
  assert.match(r.all, /pathless tell for the test/);
  assert.ok(!existsSync(out));
});
