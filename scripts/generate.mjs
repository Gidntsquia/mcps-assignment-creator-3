#!/usr/bin/env node
// Usage: node scripts/generate.mjs "<request>" <outdir>   (run through scripts/generate.sh)
// Progress goes to stderr; the result line goes to stdout.
import { generate } from '../lib/generate.mjs';

const [request, outdir] = process.argv.slice(2);
if (!request || !outdir) {
  console.error('usage: scripts/generate.sh "<request>" <outdir>');
  console.error('example: scripts/generate.sh "grade 7 lab on cell membranes" out/cell-lab');
  process.exit(2);
}
const quiet = process.env.MCPS_QUIET === '1';
try {
  const r = generate(request, outdir, { log: (m) => quiet || console.error(m) });
  if (r.ok) {
    console.log(`wrote ${r.files.join(', ')}`);
    process.exit(0);
  }
  console.log(r.message);
  for (const l of r.lines) console.log(`  ${l}`);
  process.exit(1);
} catch (e) {
  console.log(`failed: ${e.message}`);
  process.exit(2);
}
