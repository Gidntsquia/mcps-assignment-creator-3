// The skill file, the critic agent and the README.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from './helpers.mjs';
import { flagText } from '../lib/flag.mjs';

const read = (p) => readFileSync(join(ROOT, p), 'utf8');

test('SKILL.md is named mcps-assignment and runs scripts/generate.sh with the request', () => {
  const s = read('.claude/skills/mcps-assignment/SKILL.md');
  assert.match(s, /^---\n[\s\S]*?^name: *mcps-assignment$/m);
  assert.match(s, /^description: .{20,}/m);
  assert.match(s, /scripts\/generate\.sh/);
  assert.match(s, /\$ARGUMENTS/);
  assert.match(s, /failed: AI prose remained after 3 rounds/);
});

test('the critic agent describes AI prose, reads the tells list and asks for field, quote and tell', () => {
  const s = read('.claude/agents/ai-prose-checker.md');
  assert.match(s, /^---\n[\s\S]*?^name: *ai-prose-checker$/m);
  assert.ok(s.length > 4000, 'a thorough account');
  assert.match(s, /data\/ai-tells\.json/);
  for (const w of ['path', 'quote', 'tell', 'em dash', 'rule of three', 'Imagine', 'encourag']) assert.ok(s.includes(w), w);
});

test('generate.sh is executable', () => {
  assert.ok(statSync(join(ROOT, 'scripts/generate.sh')).mode & 0o111);
});

test('README covers install, running the skill, the test variables and the Gemini seam, with no API key', () => {
  const s = read('README.md');
  for (const w of ['/mcps-assignment', 'scripts/generate.sh', 'MCPS_GENERATE_CMD', 'MCPS_CRITIC_CMD', 'Gemini', 'claude -p']) assert.ok(s.includes(w), w);
  assert.doesNotMatch(s, /ANTHROPIC_API_KEY|GEMINI_API_KEY|sk-ant-/);
});

test('the fixed wording the driver prints passes the flagger', () => {
  const s = read('lib/generate.mjs');
  const said = [...s.matchAll(/say\(`([^`]*)`/g)].map((m) => m[1]);
  assert.ok(said.length > 0);
  for (const t of said) assert.deepEqual(flagText(t.replace(/\$\{[^}]*\}/g, 'x')), [], t);
});
