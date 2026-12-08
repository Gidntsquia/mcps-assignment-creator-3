import { test } from 'node:test';
import assert from 'node:assert/strict';
import { data } from './helpers.mjs';

test('policy: every rule has text, an MCPS source URL and a retrieval date', () => {
  const { rules } = data('mcps-policy.json');
  const ids = new Set();
  for (const r of rules) {
    assert.ok(r.id && !ids.has(r.id), `unique id ${r.id}`);
    ids.add(r.id);
    assert.ok(['grading', 'homework'].includes(r.topic), `${r.id} topic`);
    assert.ok(r.rule.length > 20, `${r.id} rule text`);
    assert.match(r.source_url, /^https:\/\/(www|ww2)\.montgomeryschoolsmd\.org\//, `${r.id} source`);
    assert.match(r.retrieved, /^\d{4}-\d{2}-\d{2}$/, `${r.id} date`);
  }
  assert.ok(rules.filter((r) => r.topic === 'grading').length >= 2);
  assert.ok(rules.filter((r) => r.topic === 'homework').length >= 1);
});

test('policy: every assignment type has a grading category', () => {
  const p = data('mcps-policy.json');
  for (const t of ['worksheet', 'lab', 'quiz', 'cer']) {
    assert.ok(['All Tasks', 'Practice/Preparation'].includes(p.category_by_type[t]), t);
  }
});

test('curriculum: grades 6 to 8 each have at least 3 units with topics and MS NGSS codes', () => {
  const c = data('curriculum.json');
  assert.match(c.source_url, /montgomeryschoolsmd\.org/);
  for (const g of ['6', '7', '8']) {
    const units = c.grades[g].units;
    assert.ok(units.length >= 3, `grade ${g}`);
    for (const u of units) {
      assert.ok(u.name, 'name');
      assert.ok(u.topics.length > 0, `${u.name} topics`);
      assert.ok(u.ngss.length > 0, `${u.name} ngss`);
      for (const code of u.ngss) assert.match(code, /^MS-(PS|LS|ESS|ETS)\d-\d+$/, `${u.name} ${code}`);
    }
  }
});

test('tells: at least 40 entries, unique ids, each pattern compiles and matches its own example', () => {
  const tells = data('ai-tells.json');
  assert.ok(Array.isArray(tells) && tells.length >= 40, `has ${tells.length}`);
  const ids = new Set();
  for (const t of tells) {
    assert.ok(t.id && !ids.has(t.id), `unique id ${t.id}`);
    ids.add(t.id);
    assert.ok(t.why && t.kind && t.example, `${t.id} fields`);
    assert.match(t.example, new RegExp(t.pattern, 'iu'), `${t.id} matches its example`);
  }
  for (const id of ['delve', 'fascinating', 'crucial', 'tapestry', 'lets-explore', 'imagine', 'in-conclusion', 'em-dash', 'emoji', 'rule-of-three', 'not-just-but']) {
    assert.ok(ids.has(id), `includes ${id}`);
  }
});
