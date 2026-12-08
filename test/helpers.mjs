import { readFileSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';

export const ROOT = new URL('../', import.meta.url).pathname;
export const TYPES = ['worksheet', 'lab', 'quiz', 'cer'];

export function fixture(type) {
  return JSON.parse(readFileSync(join(ROOT, 'fixtures', `${type}.json`), 'utf8'));
}

export function data(name) {
  return JSON.parse(readFileSync(join(ROOT, 'data', name), 'utf8'));
}

export function words(n, w = 'word') {
  return Array(n).fill(w).join(' ');
}

// Runs a script on an assignment written to a temp file; returns {status, out}.
export function run(script, assignment) {
  const dir = mkdtempSync(join(tmpdir(), 'mcps-test-'));
  const file = join(dir, 'a.json');
  writeFileSync(file, typeof assignment === 'string' ? assignment : JSON.stringify(assignment));
  const r = spawnSync(process.execPath, [join(ROOT, 'scripts', script), file], { encoding: 'utf8' });
  return { status: r.status, out: r.stdout + r.stderr };
}
