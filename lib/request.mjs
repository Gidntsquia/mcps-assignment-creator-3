// Step 1 of the driver: reads grade, assignment type, unit and NGSS code from a
// short teacher request such as "grade 7 lab on cell membranes", using
// data/curriculum.json for the units and data/ngss.json to pick the standard.
import { readFileSync } from 'node:fs';

const ROOT = new URL('../', import.meta.url);
const load = (name) => JSON.parse(readFileSync(new URL(`data/${name}`, ROOT), 'utf8'));

const NUMBER_WORDS = { sixth: 6, seventh: 7, eighth: 8, six: 6, seven: 7, eight: 8 };

const TYPES = [
  ['cer', /\bc\.?e\.?r\b|\bclaim\W+evidence/i],
  ['lab', /\blab\b|\blabs\b|\binvestigat\w*|\bexperiment\w*/i],
  ['quiz', /\bquiz\w*|\btest\b|\bassessment\b|\bexam\b/i],
  ['worksheet', /\bworksheet\w*|\bpractice\b|\bhomework\b|\breview\b/i],
];

const STOP = new Set(
  'a an the on about of for in to and or with why how what does do is are has have that this my our class grade gr th students student make write create please need new short'.split(' '),
);

function stem(w) {
  if (w.length > 4 && w.endsWith('ies')) return w.slice(0, -3) + 'y';
  if (w.length > 3 && w.endsWith('s') && !w.endsWith('ss')) return w.slice(0, -1);
  return w;
}

export function words(text) {
  return String(text)
    .toLowerCase()
    .replace(/[’']s\b/g, '')
    .split(/[^a-z0-9]+/)
    .filter((w) => w && !STOP.has(w) && !/^\d+$/.test(w))
    .map(stem);
}

// Two words match when they are the same or one starts the other (magnet, magnetic).
function same(a, b) {
  if (a === b) return true;
  const [s, l] = a.length < b.length ? [a, b] : [b, a];
  return s.length >= 5 && l.startsWith(s);
}

function overlap(topicWords, text) {
  const ws = words(text);
  return topicWords.filter((t) => ws.some((w) => same(t, w))).length;
}

function readGrade(text) {
  const m =
    text.match(/\bgrade\s*(\d+)\b/i) ||
    text.match(/\bgr\.?\s*(\d+)\b/i) ||
    text.match(/\b(\d+)(?:st|nd|rd|th)\b/i) ||
    text.match(/\b(\d+)\s*(?:grade|graders?)\b/i);
  if (m) return Number(m[1]);
  const w = text.match(/\b(?:grade\s+)?(sixth|seventh|eighth|six|seven|eight)(?:\s+grade)?\b/i);
  return w ? NUMBER_WORDS[w[1].toLowerCase()] : null;
}

function readType(text) {
  for (const [type, re] of TYPES) if (re.test(text)) return type;
  return 'worksheet';
}

function readTopic(text) {
  const on = text.match(/\b(?:on|about|covering)\s+(.+)$/i);
  let t = on ? on[1] : text;
  t = t.replace(/\b(?:grade\s*\d+|\d+(?:st|nd|rd|th)\s*grade|(?:sixth|seventh|eighth)\s*grade)\b/gi, ' ');
  if (!on) for (const [, re] of TYPES) t = t.replace(new RegExp(re.source, 'gi'), ' ');
  return t.replace(/\s+/g, ' ').trim().replace(/[.?!]+$/, '');
}

// Best unit for the topic words: the closest single topic counts most, and
// matches across the unit's other topics and its name break ties.
function scoreUnit(unit, tw) {
  const phrases = [unit.name, ...unit.topics];
  const best = Math.max(...phrases.map((p) => overlap(tw, p)));
  const spread = overlap(tw, phrases.join(' '));
  return best + spread / 10;
}

function pickStandard(unit, tw, ngss) {
  let best = null;
  let bestScore = -1;
  for (const code of unit.ngss) {
    const score = overlap(tw, ngss.codes[code] || '') - (code.startsWith('MS-ETS') ? 0.5 : 0);
    if (score > bestScore) {
      best = code;
      bestScore = score;
    }
  }
  return best;
}

export function parseRequest(request, curriculum = load('curriculum.json'), ngss = load('ngss.json')) {
  const text = String(request || '').trim();
  if (!text) throw new Error('the request is empty; say a grade, a type and a topic, such as "grade 7 lab on cell membranes"');
  const grade = readGrade(text);
  if (grade !== null && ![6, 7, 8].includes(grade)) throw new Error(`grade ${grade} is not covered; use grade 6, 7 or 8`);
  const type = readType(text);
  const topic = readTopic(text);
  const tw = words(topic);
  const grades = grade ? [String(grade)] : ['6', '7', '8'];

  let pick = null;
  for (const g of grades) {
    for (const unit of curriculum.grades[g].units) {
      const score = scoreUnit(unit, tw);
      if (score > 0 && (!pick || score > pick.score)) pick = { grade: Number(g), unit, score };
    }
  }
  if (!pick) {
    const where = grade ? `no grade ${grade} unit` : 'no grade 6, 7 or 8 unit';
    const list = grades.map((g) => curriculum.grades[g].units.map((u) => u.name).join('; ')).join('; ');
    throw new Error(`${where} in the MCPS curriculum covers "${topic}". Units: ${list}`);
  }
  return {
    request: text,
    grade: pick.grade,
    type,
    topic,
    unit: pick.unit.name,
    unitTopics: pick.unit.topics,
    standard: pickStandard(pick.unit, tw, ngss),
    standardText: ngss.codes[pickStandard(pick.unit, tw, ngss)] || '',
  };
}
