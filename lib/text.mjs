// Word and sentence counting shared by the validator and its tests.

const ABBREVIATIONS = /\b(?:e\.g|i\.e|etc|vs|approx|Mr|Mrs|Ms|Dr|St|Fig|No)\.(?=\s)/gi;

export function countWords(text) {
  const t = String(text).trim();
  return t ? t.split(/\s+/).length : 0;
}

export function countSentences(text) {
  const t = String(text).replace(ABBREVIATIONS, (m) => m.slice(0, -1)).trim();
  if (!t) return 0;
  const ends = t.match(/[.!?]+(?=["')\]]*(?:\s|$))/g) || [];
  // Text with no end mark still counts as one sentence; trailing words after
  // the last end mark count as one more.
  const lastEnd = /[.!?]["')\]]*$/.test(t);
  return ends.length + (lastEnd ? 0 : 1);
}

// Every string in a JSON value with its field path, such as items[2].prompt.
export function* strings(value, path = '') {
  if (typeof value === 'string') yield [path, value];
  else if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) yield* strings(value[i], `${path}[${i}]`);
  } else if (value && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) yield* strings(v, path ? `${path}.${k}` : k);
  }
}
