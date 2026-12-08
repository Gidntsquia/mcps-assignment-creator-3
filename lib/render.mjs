// Renders one assignment into the four printed files. No AI call.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { checkSchema, loadSchema } from './schema.mjs';
import { validate } from './validate.mjs';
import { studentPage, teacherPage, loadPolicy } from './pages.mjs';
import { toHtml } from './html.mjs';
import { toDocx } from './docx.mjs';
import { T } from './template.mjs';

export const FILES = ['assignment.html', 'assignment.docx', 'answer-key.html', 'answer-key.docx'];

// Structure problems (missing or wrong fields) stop the render. Word caps and
// curriculum mismatches come back as warnings, so a teacher who lengthens a
// question by hand can still print it.
export function check(a) {
  const schema = loadSchema();
  const errors = checkSchema(a, schema, { caps: false });
  const warnings = errors.length ? [] : validate(a, { schema });
  return { errors, warnings };
}

export function renderAll(a, policy = loadPolicy()) {
  const student = studentPage(a);
  const teacher = teacherPage(a, policy);
  const keyTitle = `${a.title}: ${T.answerKey}`;
  return {
    'assignment.html': toHtml(a.title, student),
    'assignment.docx': toDocx(a.title, student),
    'answer-key.html': toHtml(keyTitle, teacher),
    'answer-key.docx': toDocx(keyTitle, teacher),
  };
}

export function renderTo(a, outdir) {
  const files = renderAll(a);
  mkdirSync(outdir, { recursive: true });
  for (const [name, data] of Object.entries(files)) writeFileSync(join(outdir, name), data);
  return FILES.map((f) => join(outdir, f));
}
