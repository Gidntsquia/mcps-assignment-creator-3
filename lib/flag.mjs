// The word-list flagger: finds every entry of data/ai-tells.json in an assignment.
import { readFileSync } from 'node:fs';
import { strings } from './text.mjs';

const ROOT = new URL('../', import.meta.url);

export function loadTells() {
  return JSON.parse(readFileSync(new URL('data/ai-tells.json', ROOT), 'utf8'));
}

// Curly quotes become straight ones so "let’s" and "let's" match alike.
export function normalize(text) {
  return String(text).replace(/[‘’ʼ]/g, "'").replace(/[“”]/g, '"');
}

export function flagText(text, tells = loadTells()) {
  const t = normalize(text);
  const hits = [];
  for (const tell of tells) {
    const re = new RegExp(tell.pattern, 'giu');
    for (const m of t.matchAll(re)) {
      hits.push({ tell: tell.id, kind: tell.kind, match: m[0].trim() || m[0], why: tell.why });
    }
  }
  return hits;
}

export function flag(assignment, tells = loadTells()) {
  const hits = [];
  for (const [path, value] of strings(assignment)) {
    for (const h of flagText(value, tells)) hits.push({ path, ...h });
  }
  return hits;
}
