// Step 1 of the driver: work out grade, assignment type, unit, NGSS code and
// topic from a short teacher request such as "grade 7 lab on cell membranes".
// No AI call: it matches words against data/curriculum.json.
import { loadCurriculum } from './validate.mjs';

// Key words for each NGSS middle school code in the curriculum, used to pick
// the code that best fits the topic. Paraphrased from the NGSS performance
// expectations.
export const NGSS_WORDS = {
  'MS-ESS1-1': 'moon phase phases eclipse eclipses season seasons earth sun moon system model tilt',
  'MS-ESS1-2': 'gravity galaxy galaxies solar system orbit orbits',
  'MS-ESS1-3': 'planet planets scale solar system properties asteroid',
  'MS-ESS1-4': 'rock layers strata geologic time scale fossil relative age history',
  'MS-ESS2-1': 'rock cycle minerals energy flow earth materials',
  'MS-ESS2-2': 'weathering erosion deposition geoscience processes surface',
  'MS-ESS2-3': 'plate plates tectonics continents fossils seafloor spreading',
  'MS-ESS2-4': 'water cycle evaporation condensation precipitation runoff transpiration',
  'MS-ESS2-5': 'air masses weather fronts pressure humidity weather data',
  'MS-ESS2-6': 'unequal heating ocean currents circulation climate atmosphere',
  'MS-ESS3-1': 'natural resources minerals energy fossil fuels groundwater distribution',
  'MS-ESS3-2': 'natural hazards earthquakes volcanoes floods forecast',
  'MS-ESS3-3': 'human impact pollution watershed land use environment',
  'MS-ESS3-4': 'population consumption resources impact',
  'MS-ESS3-5': 'climate change global temperature greenhouse',
  'MS-ETS1-1': 'design problem criteria constraints engineering',
  'MS-ETS1-2': 'design solutions evaluate compare',
  'MS-ETS1-3': 'design test data best',
  'MS-LS1-1': 'cell cells living things microscope unicellular multicellular',
  'MS-LS1-2': 'cell parts membrane membranes nucleus organelles mitochondria chloroplast wall function',
  'MS-LS1-3': 'body systems tissues organs organization',
  'MS-LS1-4': 'animal behavior plant structures reproduction pollination',
  'MS-LS1-5': 'environment genetic growth organisms factors',
  'MS-LS1-6': 'photosynthesis plants sunlight glucose',
  'MS-LS1-7': 'cellular respiration food energy molecules',
  'MS-LS1-8': 'senses nervous system brain receptors',
  'MS-LS2-1': 'populations resources limiting factors predator prey',
  'MS-LS2-2': 'interactions competition predation mutualism symbiosis',
  'MS-LS2-3': 'food web food chain producers consumers decomposers energy flow matter cycle',
  'MS-LS2-4': 'ecosystem changes biodiversity disruption',
  'MS-LS2-5': 'ecosystem services biodiversity solutions',
  'MS-LS3-1': 'mutations genes proteins traits',
  'MS-LS3-2': 'heredity punnett square sexual asexual reproduction genotype phenotype',
  'MS-LS4-1': 'fossil record extinction history life',
  'MS-LS4-2': 'anatomical homologous structures common ancestry cladogram',
  'MS-LS4-3': 'embryo embryos development similarities',
  'MS-LS4-4': 'natural selection variation traits survival',
  'MS-LS4-5': 'selective breeding genetic engineering artificial selection',
  'MS-LS4-6': 'adaptation populations over time',
  'MS-PS1-1': 'atoms molecules structure models',
  'MS-PS1-2': 'chemical reaction properties substances',
  'MS-PS1-3': 'synthetic materials natural resources',
  'MS-PS1-4': 'thermal energy states of matter particles solid liquid gas',
  'MS-PS1-5': 'conservation of mass atoms reaction',
  'MS-PS1-6': 'thermal energy device chemical process',
  'MS-PS2-1': 'newton third law collisions',
  'MS-PS2-2': 'motion force forces mass newton speed velocity acceleration friction',
  'MS-PS2-3': 'electric magnetic forces electromagnet motor circuits',
  'MS-PS2-4': 'gravitational interactions mass gravity',
  'MS-PS2-5': 'fields static electricity magnets magnetic',
  'MS-PS3-1': 'kinetic energy mass speed',
  'MS-PS3-2': 'potential energy distance',
  'MS-PS3-3': 'thermal energy transfer insulation',
  'MS-PS3-4': 'temperature thermal energy mass',
  'MS-PS3-5': 'energy transfer kinetic',
  'MS-PS4-1': 'waves amplitude wavelength frequency sound',
  'MS-PS4-2': 'light waves reflected absorbed transmitted electromagnetic spectrum',
  'MS-PS4-3': 'digital analog signals',
};

export const TYPE_WORDS = [
  ['cer', /\bcer\b|\bclaims?\b|claim[, ]+evidence|\bargument\b/i],
  ['lab', /\blab\b|\blabs\b|\blaboratory\b|\binvestigation\b|\bexperiment\b|\binvestigate\b/i],
  ['quiz', /\bquiz(?:zes)?\b|\btest\b|\bassessment\b|\bexam\b/i],
  ['worksheet', /\bworksheet\b|\bpractice\b|\bhomework\b|\breview\b|\bclasswork\b/i],
];

const STOP = new Set(
  'a an the and or of on about for to in with grade th 6th 7th 8th sixth seventh eighth lab labs worksheet quiz test cer task writing assignment practice homework review investigation experiment assessment science class my me make write create please why how what is are does do has have'.split(' '),
);

export function stem(w) {
  return w.toLowerCase().replace(/[^a-z0-9]/g, '').replace(/(?:ies)$/, 'y').replace(/(?:es|s)$/, '');
}

export function words(text) {
  return String(text).toLowerCase().split(/[^a-z0-9']+/).map((w) => w.replace(/'s$/, '')).filter((w) => w && !STOP.has(w));
}

function score(topicWords, text) {
  const bag = new Set(words(text).map(stem));
  let s = 0;
  for (const w of topicWords) if (bag.has(stem(w))) s += 1;
  return s;
}

export function parseGrade(text) {
  const m = String(text).match(/\bgrade\s*([678])\b|\b([678])(?:th)?[\s-]*grade\b|\b(sixth|seventh|eighth)\b/i);
  if (!m) return null;
  if (m[3]) return { sixth: 6, seventh: 7, eighth: 8 }[m[3].toLowerCase()];
  return Number(m[1] || m[2]);
}

export function parseType(text) {
  for (const [type, re] of TYPE_WORDS) if (re.test(text)) return type;
  return 'worksheet';
}

export function parseTopic(text) {
  let t = String(text)
    .replace(/\bgrade\s*[678]\b|\b[678](?:th)?[\s-]*grade\b|\b(?:sixth|seventh|eighth)[\s-]*grade\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const m = t.match(/\b(?:on|about|covering|for)\s+(.+)$/i);
  if (m) t = m[1];
  else for (const [, re] of TYPE_WORDS) t = t.replace(new RegExp(re.source, 'gi'), ' ');
  return t.replace(/^(?:the|a|an)\s+/i, '').replace(/[.?!]+$/, '').replace(/\s+/g, ' ').trim();
}

// Returns {grade, type, unit, standard, topic} or throws with a plain message.
export function parseRequest(text, curriculum = loadCurriculum()) {
  if (!String(text || '').trim()) throw new Error('the request is empty; say the grade, the type and the topic, such as "grade 7 lab on cell membranes"');
  const type = parseType(text);
  const topic = parseTopic(text) || String(text).trim();
  const tw = words(topic);
  let grade = parseGrade(text);
  const grades = grade ? [grade] : [6, 7, 8];

  let best = null;
  for (const g of grades) {
    const units = curriculum.grades[String(g)]?.units || [];
    for (const u of units) {
      // Unit topics count double: they are the most specific words.
      const s = 2 * score(tw, u.topics.join(' ')) + score(tw, u.name) + Math.max(0, ...u.ngss.map((c) => score(tw, NGSS_WORDS[c] || '')));
      if (!best || s > best.s) best = { s, g, u };
    }
  }
  if (!best) throw new Error(`no units found for grade ${grade}`);
  if (!grade) {
    if (best.s === 0) throw new Error('say which grade (6, 7 or 8), such as "grade 7 lab on cell membranes"');
    grade = best.g;
  }
  const unit = best.u;
  let standard = unit.ngss.find((c) => !c.startsWith('MS-ETS')) || unit.ngss[0];
  let top = score(tw, NGSS_WORDS[standard] || '');
  for (const c of unit.ngss) {
    const s = score(tw, NGSS_WORDS[c] || '');
    if (s > top) {
      top = s;
      standard = c;
    }
  }
  return { grade, type, unit: unit.name, unitTopics: unit.topics, standard, topic, matched: best.s > 0 };
}
