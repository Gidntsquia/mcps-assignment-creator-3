#!/usr/bin/env node
// Usage: node scripts/flag.mjs <assignment.json>
// Exits 0 when no entry of data/ai-tells.json is found in any field;
// otherwise prints each hit (field path, matched text, tell) and exits 1.
import { readFileSync } from 'node:fs';
import { flag } from '../lib/flag.mjs';

const file = process.argv[2];
if (!file) {
  console.error('usage: node scripts/flag.mjs <assignment.json>');
  process.exit(2);
}
let data;
try {
  data = JSON.parse(readFileSync(file, 'utf8'));
} catch (e) {
  console.error(`${file}: not readable JSON (${e.message})`);
  process.exit(1);
}
const hits = flag(data);
if (hits.length) {
  for (const h of hits) console.log(`${h.path}: "${h.match}" (${h.tell}: ${h.why})`);
  console.log(`${file}: ${hits.length} AI tell${hits.length === 1 ? '' : 's'} found`);
  process.exit(1);
}
console.log(`${file}: no AI tells found`);
