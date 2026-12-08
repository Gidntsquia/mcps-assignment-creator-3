// Full validation of one assignment: the schema, then the checks a schema
// cannot express (unit and standard against the curriculum, table shape).
import { readFileSync } from 'node:fs';
import { checkSchema, loadSchema } from './schema.mjs';
import { strings } from './text.mjs';

// Points, due dates and deadlines belong in Canvas or are said aloud; no field may carry them.
export const LOGISTICS = /\bdue date\b|\bdue (?:on|by|monday|tuesday|wednesday|thursday|friday|tomorrow)\b|\bdeadline\b|\b\d+ *(?:points?|pts)\b/i;

const ROOT = new URL('../', import.meta.url);

export function loadCurriculum() {
  return JSON.parse(readFileSync(new URL('data/curriculum.json', ROOT), 'utf8'));
}

export function validate(a, { schema = loadSchema(), curriculum = loadCurriculum() } = {}) {
  const errors = checkSchema(a, schema);
  if (!a || typeof a !== 'object' || Array.isArray(a)) return errors;

  const grade = curriculum.grades[String(a.grade)];
  if (grade && typeof a.unit === 'string') {
    const unit = grade.units.find((u) => u.name === a.unit);
    if (!unit) {
      errors.push({ path: 'unit', message: `is not a grade ${a.grade} unit; use one of: ${grade.units.map((u) => u.name).join('; ')}` });
    } else if (typeof a.standard === 'string' && !unit.ngss.includes(a.standard)) {
      errors.push({ path: 'standard', message: `${a.standard} is not listed for "${a.unit}"; use one of: ${unit.ngss.join(', ')}` });
    }
  }

  if (a.type === 'cer' && Array.isArray(a.data_table?.rows) && Array.isArray(a.data_table?.columns)) {
    a.data_table.rows.forEach((r, i) => {
      if (Array.isArray(r) && r.length !== a.data_table.columns.length) {
        errors.push({ path: `data_table.rows[${i}]`, message: `has ${r.length} cells; the table has ${a.data_table.columns.length} columns` });
      }
    });
  }

  // A multiple-choice answer must start with one of the choices.
  for (const [i, item] of (Array.isArray(a.items) ? a.items : []).entries()) {
    if (Array.isArray(item?.choices) && typeof item.answer === 'string') {
      const ans = item.answer.trim().toLowerCase();
      if (!item.choices.some((c) => typeof c === 'string' && ans.startsWith(c.trim().toLowerCase()))) {
        errors.push({ path: `items[${i}].answer`, message: 'must start with the text of the right choice' });
      }
    }
  }
  errors.push(...logistics(a));
  return errors;
}

export function logistics(a) {
  const errors = [];
  for (const [path, v] of strings(a)) {
    const m = v.match(LOGISTICS);
    if (m) errors.push({ path, message: `mentions "${m[0]}"; points and due dates go in Canvas, not on the assignment` });
  }
  return errors;
}
