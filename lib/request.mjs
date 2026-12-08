// Step 1 of the driver: work out grade, type, unit and the unit's NGSS codes
// from a short teacher request and data/curriculum.json. No AI call.
import { loadCurriculum } from './validate.mjs';

const GRADE_WORDS = { sixth: 6, seventh: 7, eighth: 8 };

const TYPE_WORDS = [
  ['cer', /\bcer\b|\bclaim[\s,-]+evidence\b|\bclaims?\b/i],
  ['lab', /\blabs?\b|\binvestigations?\b|\bexperiments?\b/i],
  ['quiz', /\bquiz(?:zes)?\b|\btests?\b|\bassessments?\b|\bcheck[- ]?ins?\b/i],
  ['worksheet', /\bworksheets?\b|\bpractice\b|\bhomework\b|\bclasswork\b|\bwarm[- ]?ups?\b/i],
];

const STOP = new Set(
  'a an the on of for about and or to in with grade th sixth seventh eighth worksheet worksheets practice homework classwork lab labs investigation experiment quiz test assessment cer claim evidence reasoning task writing why how what does do is are has have make me please science middle school mcps level unit topic'.split(' '),
);

function stem(w) {
  if (w.length > 4 && w.endsWith('ies')) return w.slice(0, -3) + 'y';
  if (w.length > 3 && w.endsWith('s') && !w.endsWith('ss')) return w.slice(0, -1);
  return w;
}

export function tokens(text) {
  return String(text)
    .toLowerCase()
    .replace(/[’']s\b/g, '')
    .split(/[^a-z0-9]+/)
    .filter((w) => w && !STOP.has(w) && !/^\d+$/.test(w))
    .map(stem);
}

export class RequestError extends Error {}

export function parseRequest(request, curriculum = loadCurriculum()) {
  const text = String(request || '').trim();
  if (!text) throw new RequestError('the request is empty; say the grade, the type and the topic, such as "grade 7 lab on cell membranes"');

  let grade = null;
  const m = text.match(/\b(?:grade|gr\.?)\s*(\d{1,2})\b|\b(\d{1,2})(?:st|nd|rd|th)?[- ]grade\b/i);
  if (m) grade = Number(m[1] || m[2]);
  else {
    const w = text.toLowerCase().match(/\b(sixth|seventh|eighth)\b/);
    if (w) grade = GRADE_WORDS[w[1]];
  }
  if (grade !== null && ![6, 7, 8].includes(grade)) {
    throw new RequestError(`grade ${grade} is not covered; this skill writes science assignments for grades 6, 7 and 8 only`);
  }

  let type = null;
  for (const [t, re] of TYPE_WORDS) if (re.test(text)) { type = t; break; }
  const typeGiven = type !== null;
  if (!type) type = 'worksheet';

  const topic = text
    .replace(/\b(?:grade|gr\.?)\s*\d{1,2}\b|\b\d{1,2}(?:st|nd|rd|th)?[- ]grade\b|\b(?:sixth|seventh|eighth)\b/gi, ' ')
    .replace(/\b(?:an?\s+)?(?:worksheets?|practice|homework|classwork|labs?|investigations?|experiments?|quiz(?:zes)?|tests?|assessments?|cer(?:\s+tasks?)?)\s+(?:on|about|for|of)\s+/i, ' ')
    .replace(/^\W*(?:an?\s+)?/i, '')
    .replace(/\s+/g, ' ')
    .trim();
  const want = tokens(topic);

  // Score every unit (of the grade, or of all grades) by how many request
  // words appear in its name and topics; a whole topic phrase found in the
  // request counts extra.
  const grades = grade ? [String(grade)] : ['6', '7', '8'];
  let best = null;
  for (const g of grades) {
    for (const unit of curriculum.grades[g].units) {
      const have = new Set(tokens([unit.name, ...unit.topics].join(' ')));
      let score = want.filter((w) => have.has(w)).length;
      for (const t of unit.topics) {
        const tt = tokens(t);
        if (tt.length && tt.every((w) => want.includes(w))) score += tt.length;
      }
      if (score > 0 && (!best || score > best.score)) best = { grade: Number(g), unit, score };
    }
  }

  if (!best && !grade) {
    throw new RequestError('could not tell the grade from the request; say grade 6, 7 or 8');
  }
  const g = best ? best.grade : grade;
  return {
    request: text,
    grade: g,
    type,
    typeGiven,
    topic: topic || text,
    unit: best ? best.unit : null,
    units: curriculum.grades[String(g)].units,
  };
}
