// Driver tests. No AI call: MCPS_GENERATE_CMD and MCPS_CRITIC_CMD stand in.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, existsSync, readFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ROOT, fixture, TYPES } from './helpers.mjs';
import { parseRequest } from '../lib/request.mjs';
import { firstDraftPrompt, rewritePrompt } from '../lib/prompt.mjs';
import { parsePath, getPath, setPath, checkFindings, applyFixes, collect, review } from '../lib/generate.mjs';
import { parseJson, ask } from '../lib/ai.mjs';
import { loadSchema } from '../lib/schema.mjs';
import { flagText } from '../lib/flag.mjs';

const FILES = ['assignment.json', 'assignment.html', 'assignment.docx', 'answer-key.html', 'answer-key.docx'];

function tmp() {
  return mkdtempSync(join(tmpdir(), 'mcps-gen-'));
}

function gen(request, outdir, env) {
  const r = spawnSync('bash', [join(ROOT, 'scripts/generate.sh'), request, outdir], {
    cwd: ROOT,
    encoding: 'utf8',
    env: { ...process.env, ...env, MCPS_AI: 'none-in-tests' },
  });
  return { status: r.status, out: r.stdout, err: r.stderr };
}

test('requests map to grade, type, unit and NGSS code from the curriculum', () => {
  const cases = [
    ['grade 7 lab on cell membranes', 7, 'lab', 'Cellular Structure and Processes', 'MS-LS1-2'],
    ['grade 6 worksheet on the water cycle', 6, 'worksheet', 'Atmospheric Phenomenon', 'MS-ESS2-4'],
    ['grade 8 CER on why the Moon has phases', 8, 'cer', 'A Voyage through Space', 'MS-ESS1-1'],
    ['8th grade quiz on chemical reactions', 8, 'quiz', 'Matter and Its Interactions', 'MS-PS1-2'],
  ];
  for (const [req, grade, type, unit, standard] of cases) {
    const r = parseRequest(req);
    assert.deepEqual([r.grade, r.type, r.unit, r.standard], [grade, type, unit, standard], req);
  }
  assert.equal(parseRequest('lab on photosynthesis').grade, 7);
  assert.throws(() => parseRequest(''), /empty/);
});

test('the first-draft prompt is built from the schema and carries the tells list and plain examples', () => {
  const schema = loadSchema();
  for (const type of TYPES) {
    const req = { ...parseRequest(`grade 7 ${type} on cells`), request: `grade 7 ${type} on cells` };
    const p = firstDraftPrompt(req);
    const branch = schema.$defs[type];
    for (const k of branch.required) assert.match(p, new RegExp(`"${k}"`), `${type} prompt names ${k}`);
    assert.match(p, /at most 45 words and 3 sentences/);
    assert.match(p, /delve/);
    assert.match(p, /Plain teacher wording/);
    assert.match(p, new RegExp(req.standard));
  }
  const lab = firstDraftPrompt({ ...parseRequest('grade 7 lab on cells'), request: 'x' });
  assert.match(lab, /"steps": list of 3 to 12 strings, at most 30 words/);
});

test('the fixed prompt wording outside the quoted bad examples has no tells', () => {
  const p = rewritePrompt({ grade: 7, type: 'lab', topic: 'cells' }, [], []);
  const head = p.split('Wording that reads as AI')[0];
  assert.deepEqual(flagText(head.split('Rules for every field')[0]), []);
});

test('field paths read and write nested values', () => {
  assert.deepEqual(parsePath('data_table.rows[1][0]'), ['data_table', 'rows', 1, 0]);
  const a = fixture('cer');
  assert.equal(getPath(a, 'rubric[0].levels[1]'), a.rubric[0].levels[1]);
  assert.ok(setPath(a, 'answer_key.claim', 'New claim.'));
  assert.equal(a.answer_key.claim, 'New claim.');
  assert.equal(setPath(a, 'nope[3].x', 'y'), false);
});

test('critic findings that quote words not in the assignment are dropped; a wrong field is corrected', () => {
  const a = fixture('worksheet');
  const real = a.items[1].prompt.split(' ').slice(0, 3).join(' ');
  const out = checkFindings(a, [
    { field: 'items[1].prompt', quote: real, tell: 'test' },
    { field: 'items[0].prompt', quote: real, tell: 'wrong field' },
    { field: 'items[0].prompt', quote: 'words that are not there', tell: 'made up' },
    { field: 'unit', quote: a.unit, tell: 'fixed data' },
  ]);
  assert.deepEqual(out.map((f) => f.field), ['items[1].prompt', 'items[1].prompt']);
  assert.throws(() => checkFindings(a, { not: 'an array' }), /JSON array/);
});

test('a rewrite reply patches only the named fields; a whole assignment replaces the draft', () => {
  const a = fixture('worksheet');
  const b = applyFixes(a, { fixes: { 'items[0].prompt': 'Which layer is oldest?', grade: 8 } });
  assert.equal(b.items[0].prompt, 'Which layer is oldest?');
  assert.equal(b.grade, a.grade, 'fixed fields are not changed by a rewrite');
  assert.equal(b.items[1].prompt, a.items[1].prompt);
  assert.notEqual(a.items[0].prompt, b.items[0].prompt, 'the draft itself is not changed');
  const whole = fixture('lab');
  assert.equal(applyFixes(a, whole), whole);
});

test('collect sends only flagged fields, each with its problems', () => {
  const a = fixture('worksheet');
  a.items[2].prompt += " Let's delve in.";
  const r = { errors: [], hits: [], findings: [{ field: 'items[4].answer', quote: 'x', tell: 'tone' }] };
  r.hits = review(a, { critic: false }).hits;
  const { flagged, general } = collect(a, r);
  assert.deepEqual(flagged.map((f) => f.path).sort(), ['items[2].prompt', 'items[4].answer']);
  assert.equal(general.length, 0);
  const p = rewritePrompt({ grade: 6, type: 'worksheet', topic: 'rocks' }, flagged, general);
  assert.match(p, /items\[2\]\.prompt/);
  assert.ok(!p.includes(a.items[0].prompt), 'unflagged fields are not sent');
});

test('parseJson takes a fenced or wrapped reply', () => {
  assert.deepEqual(parseJson('```json\n{"a":1}\n```'), { a: 1 });
  assert.deepEqual(parseJson('Here it is:\n[]'), []);
  assert.throws(() => parseJson('no json here'), /not JSON/);
});

test('the Gemini adapter is a documented seam that is not built', () => {
  const saved = { ...process.env };
  delete process.env.MCPS_GENERATE_CMD;
  process.env.MCPS_AI = 'gemini';
  try {
    assert.throws(() => ask('write', 'hi'), /Gemini adapter is not built/);
  } finally {
    process.env = saved;
  }
});

for (const type of TYPES) {
  test(`${type}: with a clean stub and an empty critic the driver writes all five files`, () => {
    const out = join(tmp(), 'o');
    const r = gen(`grade 7 ${type} on cells`, out, { MCPS_GENERATE_CMD: `cat fixtures/${type}.json`, MCPS_CRITIC_CMD: 'echo []' });
    assert.equal(r.status, 0, r.out + r.err);
    for (const f of FILES) assert.ok(existsSync(join(out, f)), f);
    assert.equal(r.out.trim().split('\n').length, 1, 'one result line');
    assert.match(r.out, /assignment\.json.*answer-key\.docx/);
    const a = JSON.parse(readFileSync(join(out, 'assignment.json'), 'utf8'));
    assert.equal(a.unit, 'Cellular Structure and Processes', 'unit comes from the request');
  });
}

test('a draft that keeps an AI tell fails after 3 rounds and writes nothing', () => {
  const dir = tmp();
  const bad = fixture('worksheet');
  bad.items[0].prompt += " Let's delve into this fascinating topic.";
  writeFileSync(join(dir, 'bad.json'), JSON.stringify(bad));
  const count = join(dir, 'count');
  const out = join(dir, 'o');
  const r = gen('grade 6 worksheet on weather', out, {
    MCPS_GENERATE_CMD: `echo x >> '${count}'; cat '${join(dir, 'bad.json')}'`,
    MCPS_CRITIC_CMD: 'echo []',
  });
  assert.notEqual(r.status, 0);
  assert.match(r.out, /^failed: AI prose remained after 3 rounds/m);
  assert.match(r.out, /items\[0\]\.prompt: "delve"/);
  assert.equal(readFileSync(count, 'utf8').trim().split('\n').length, 3, 'one draft and two rewrites');
  assert.ok(!existsSync(out) || readdirSync(out).length === 0);
});

test('a flagged field is sent back alone and the fixed draft is written', () => {
  const dir = tmp();
  const bad = fixture('lab');
  bad.steps[0] = 'Embark on this lab by putting on goggles.';
  writeFileSync(join(dir, 'bad.json'), JSON.stringify(bad));
  writeFileSync(join(dir, 'fix.json'), JSON.stringify({ fixes: { 'steps[0]': 'Put on goggles.' } }));
  writeFileSync(join(dir, 'stub.sh'), `p=$(cat); echo "$p" > '${join(dir, 'last-prompt')}'; if echo "$p" | grep -q '"fixes"'; then cat '${join(dir, 'fix.json')}'; else cat '${join(dir, 'bad.json')}'; fi`);
  const out = join(dir, 'o');
  const r = gen('grade 7 lab on cell membranes', out, { MCPS_GENERATE_CMD: `bash '${join(dir, 'stub.sh')}'`, MCPS_CRITIC_CMD: 'echo []' });
  assert.equal(r.status, 0, r.out + r.err);
  assert.match(r.err, /round 2: clean/);
  const prompt = readFileSync(join(dir, 'last-prompt'), 'utf8');
  assert.match(prompt, /steps\[0\]/);
  assert.ok(!prompt.includes(bad.steps[1]), 'only the flagged field goes back');
  assert.equal(JSON.parse(readFileSync(join(out, 'assignment.json'), 'utf8')).steps[0], 'Put on goggles.');
});

test('critic findings alone send a field back', () => {
  const dir = tmp();
  const a = fixture('quiz');
  const quote = a.items[0].prompt.split(' ').slice(0, 2).join(' ');
  writeFileSync(join(dir, 'critic.sh'), `if [ -f '${join(dir, 'seen')}' ]; then echo '[]'; else touch '${join(dir, 'seen')}'; echo '[{"field":"items[0].prompt","quote":${JSON.stringify(quote)},"tell":"tone"}]'; fi`);
  writeFileSync(join(dir, 'stub.sh'), `if grep -q '"fixes"'; then echo '{"fixes":{"items[0].prompt":"Which part of the cell controls what goes in and out?"}}'; else cat fixtures/quiz.json; fi`);
  const out = join(dir, 'o');
  const r = gen('grade 7 quiz on cells', out, { MCPS_GENERATE_CMD: `bash '${join(dir, 'stub.sh')}'`, MCPS_CRITIC_CMD: `bash '${join(dir, 'critic.sh')}'` });
  assert.equal(r.status, 0, r.out + r.err);
  assert.match(r.err, /round 1: 1 problem/);
});

test('an AI reply that is not JSON is retried, and an AI that fails exits non-zero with no files', () => {
  const dir = tmp();
  const out = join(dir, 'o');
  let r = gen('grade 6 worksheet on weather', out, { MCPS_GENERATE_CMD: 'echo sorry', MCPS_CRITIC_CMD: 'echo []' });
  assert.notEqual(r.status, 0);
  assert.match(r.out, /^failed:/m);
  r = gen('grade 6 worksheet on weather', out, { MCPS_GENERATE_CMD: 'exit 3', MCPS_CRITIC_CMD: 'echo []' });
  assert.equal(r.status, 2);
  assert.match(r.out, /^failed: .*exited 3/m);
  assert.ok(!existsSync(out));
});

test('the skill and the critic agent files are in place', () => {
  const skill = readFileSync(join(ROOT, '.claude/skills/mcps-assignment/SKILL.md'), 'utf8');
  assert.match(skill, /^name: *mcps-assignment/m);
  assert.match(skill, /scripts\/generate\.sh/);
  const agent = readFileSync(join(ROOT, '.claude/agents/ai-prose-checker.md'), 'utf8');
  assert.match(agent, /^name: *ai-prose-checker/m);
  for (const w of ['delve', 'em dash', 'Let\'s', 'In conclusion', 'Not just X but Y', 'emoji']) assert.ok(agent.toLowerCase().includes(w.toLowerCase()), w);
});
