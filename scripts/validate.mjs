#!/usr/bin/env node
// Usage: node scripts/validate.mjs <assignment.json>
// Exits 0 when the assignment fits schema/assignment.schema.json and its caps;
// otherwise prints each problem with its field path and exits 1.
import { readFileSync } from 'node:fs';
import { validate } from '../lib/validate.mjs';

const file = process.argv[2];
if (!file) {
  console.error('usage: node scripts/validate.mjs <assignment.json>');
  process.exit(2);
}
let data;
try {
  data = JSON.parse(readFileSync(file, 'utf8'));
} catch (e) {
  console.error(`${file}: not readable JSON (${e.message})`);
  process.exit(1);
}
const errors = validate(data);
if (errors.length) {
  for (const e of errors) console.log(`${e.path}: ${e.message}`);
  console.log(`${file}: ${errors.length} problem${errors.length === 1 ? '' : 's'}`);
  process.exit(1);
}
console.log(`${file}: valid`);
