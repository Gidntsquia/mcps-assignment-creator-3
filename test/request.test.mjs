// Step 1 of the driver: grade, type, unit and NGSS code from a teacher request.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseRequest } from '../lib/request.mjs';

test('grade 7 lab on cell membranes', () => {
  const r = parseRequest('grade 7 lab on cell membranes');
  assert.equal(r.grade, 7);
  assert.equal(r.type, 'lab');
  assert.equal(r.unit, 'Cellular Structure and Processes');
  assert.equal(r.standard, 'MS-LS1-2');
  assert.match(r.topic, /cell membranes/);
});

test('grade 6 worksheet on the water cycle picks the weather unit, not the watershed unit', () => {
  const r = parseRequest('grade 6 worksheet on the water cycle');
  assert.equal(r.grade, 6);
  assert.equal(r.type, 'worksheet');
  assert.equal(r.unit, 'Atmospheric Phenomenon');
  assert.equal(r.standard, 'MS-ESS2-4');
});

test('grade 8 CER on why the Moon has phases', () => {
  const r = parseRequest('grade 8 CER on why the Moon has phases');
  assert.equal(r.grade, 8);
  assert.equal(r.type, 'cer');
  assert.equal(r.unit, 'A Voyage through Space');
  assert.equal(r.standard, 'MS-ESS1-1');
});

test('other ways of saying grade and type', () => {
  assert.equal(parseRequest('7th grade quiz on photosynthesis').grade, 7);
  assert.equal(parseRequest('7th grade quiz on photosynthesis').type, 'quiz');
  assert.equal(parseRequest('sixth grade practice on volcanoes').grade, 6);
  assert.equal(parseRequest('sixth grade practice on volcanoes').type, 'worksheet');
  assert.equal(parseRequest('8th grade claim evidence reasoning on collisions').type, 'cer');
  assert.equal(parseRequest('grade 8 investigation on magnets').type, 'lab');
  assert.equal(parseRequest('grade 6 on earthquakes').type, 'worksheet');
});

test('a request with no grade takes the grade whose unit fits the topic', () => {
  const r = parseRequest('quiz on natural selection');
  assert.equal(r.grade, 7);
  assert.equal(r.unit, 'Evolutionary Biology');
});

test('a grade outside 6 to 8 or a topic no unit covers is refused with a reason', () => {
  assert.throws(() => parseRequest('grade 10 lab on cells'), /grade 6, 7 or 8/);
  assert.throws(() => parseRequest('grade 7 worksheet on the french revolution'), /no grade 7 unit/i);
  assert.throws(() => parseRequest(''), /request/i);
});
