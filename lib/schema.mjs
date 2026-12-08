// A small JSON Schema checker for the subset used by schema/assignment.schema.json,
// plus this project's own keywords: x-cap (word and sentence caps from x-caps)
// and x-discriminator (pick the oneOf branch by the value of one property).
import { readFileSync } from 'node:fs';
import { countWords, countSentences } from './text.mjs';

const ROOT = new URL('../', import.meta.url);

export function loadSchema() {
  return JSON.parse(readFileSync(new URL('schema/assignment.schema.json', ROOT), 'utf8'));
}

export function resolve(root, node) {
  if (!node || !node.$ref) return node;
  const target = node.$ref.replace(/^#\//, '').split('/').reduce((o, k) => o[k], root);
  const { $ref, ...rest } = node;
  return { ...resolve(root, target), ...rest };
}

function typeOf(v) {
  if (v === null) return 'null';
  if (Array.isArray(v)) return 'array';
  if (Number.isInteger(v)) return 'integer';
  return typeof v;
}

// The branch of a discriminated oneOf that fits the value, or null.
export function branchFor(root, value) {
  const key = root['x-discriminator'];
  for (const b of root.oneOf || []) {
    const s = resolve(root, b);
    if (s.properties?.[key]?.const === value?.[key]) return s;
  }
  return null;
}

export function checkSchema(value, root = loadSchema(), { caps = true } = {}) {
  const errors = [];
  const err = (path, msg) => errors.push({ path: path || '(top)', message: msg });

  function walk(v, node, path) {
    const s = resolve(root, node);
    if (!s) return;
    if (s.oneOf && s['x-discriminator']) {
      const key = s['x-discriminator'];
      const b = branchFor(s, v);
      if (!b) {
        const allowed = s.oneOf.map((x) => resolve(root, x).properties[key].const);
        err(key, `must be one of ${allowed.join(', ')}`);
        return;
      }
      return walk(v, b, path);
    }
    if ('const' in s && v !== s.const) return err(path, `must be ${JSON.stringify(s.const)}`);
    if (s.enum && !s.enum.includes(v)) return err(path, `must be one of ${s.enum.join(', ')}`);
    if (s.type) {
      const t = typeOf(v);
      const ok = t === s.type || (s.type === 'number' && t === 'integer');
      if (!ok) return err(path, `must be ${s.type}, got ${t}`);
    }
    if (typeof v === 'string') {
      if (s.minLength && v.trim().length < s.minLength) err(path, `is too short (at least ${s.minLength} characters)`);
      if (s.pattern && !new RegExp(s.pattern).test(v)) err(path, `does not match ${s.pattern}`);
      if (caps && s['x-cap']) {
        const cap = root['x-caps'][s['x-cap']];
        const w = countWords(v);
        const n = countSentences(v);
        if (w > cap.words) err(path, `has ${w} words; a ${cap.label} may have at most ${cap.words}`);
        if (n > cap.sentences) err(path, `has ${n} sentences; a ${cap.label} may have at most ${cap.sentences}`);
      }
    }
    if (typeof v === 'number') {
      if (s.minimum !== undefined && v < s.minimum) err(path, `must be at least ${s.minimum}`);
      if (s.maximum !== undefined && v > s.maximum) err(path, `must be at most ${s.maximum}`);
    }
    if (Array.isArray(v)) {
      if (s.minItems !== undefined && v.length < s.minItems) err(path, `needs at least ${s.minItems} entries, has ${v.length}`);
      if (s.maxItems !== undefined && v.length > s.maxItems) err(path, `may have at most ${s.maxItems} entries, has ${v.length}`);
      if (s.items) v.forEach((x, i) => walk(x, s.items, `${path}[${i}]`));
    }
    if (typeOf(v) === 'object') {
      for (const k of s.required || []) if (!(k in v)) err(path ? `${path}.${k}` : k, 'is required');
      for (const [k, x] of Object.entries(v)) {
        const p = path ? `${path}.${k}` : k;
        if (s.properties && k in s.properties) walk(x, s.properties[k], p);
        else if (s.additionalProperties === false) err(p, 'is not an allowed field');
      }
    }
  }

  walk(value, root, '');
  return errors;
}
