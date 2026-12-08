#!/usr/bin/env node
// Usage: node scripts/render.mjs <assignment.json> <outdir>
// Writes assignment.html, assignment.docx, answer-key.html and answer-key.docx
// into <outdir> from the JSON, with no AI call. Edit the JSON (or the .docx) by
// hand and run this again to change the pages.
import { readFileSync } from 'node:fs';
import { check, renderTo } from '../lib/render.mjs';

const [file, outdir] = process.argv.slice(2);
if (!file || !outdir) {
  console.error('usage: node scripts/render.mjs <assignment.json> <outdir>');
  process.exit(2);
}
let data;
try {
  data = JSON.parse(readFileSync(file, 'utf8'));
} catch (e) {
  console.error(`${file}: not readable JSON (${e.message})`);
  process.exit(1);
}
const { errors, warnings } = check(data);
if (errors.length) {
  for (const e of errors) console.error(`${e.path}: ${e.message}`);
  console.error(`${file}: not rendered, ${errors.length} problem${errors.length === 1 ? '' : 's'}`);
  process.exit(1);
}
for (const w of warnings) console.error(`warning: ${w.path}: ${w.message}`);
const written = renderTo(data, outdir);
console.log(`wrote ${written.join(', ')}`);
