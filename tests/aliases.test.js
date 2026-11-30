// Organization aliases (lib/sources/aliases.js) and the checks that use them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sameOrg, parentOrg, namesFor } from '../lib/sources/aliases.js';
import { orgsOverlap, companyVerdict } from '../lib/sources/links.js';

test('the same school or employer under other names', () => {
  assert.ok(sameOrg('Ai2', 'Allen Institute for AI'));
  assert.ok(sameOrg('AllenAI', 'Allen Institute for Artificial Intelligence'));
  assert.ok(sameOrg('UW', 'University of Washington Information School'));
  assert.ok(sameOrg('University of Washington', 'UW Foster School of Business'));
  assert.ok(sameOrg('Georgia Tech', 'Georgia Institute of Technology'));
  assert.ok(sameOrg('Microsoft Research', 'Microsoft'));
});

test('different places stay different, including look-alike short forms', () => {
  assert.equal(sameOrg('University of Waterloo', 'UW'), false);
  assert.equal(sameOrg('Contoso', 'Fabrikam'), false);
  assert.equal(sameOrg('Acme Engineering', 'Acme'), false, 'unlisted names are left to the existing word checks');
  assert.equal(sameOrg('Washington State University', 'University of Washington'), false);
});

test('a school sub-unit points to its university', () => {
  assert.equal(parentOrg('University of Washington Information School'), 'University of Washington');
  assert.equal(parentOrg('Stanford University Graduate School of Business'), 'Stanford University');
  assert.ok(namesFor('UW Foster School of Business').includes('University of Washington'));
});

test("the lookup's organization checks now accept aliases", () => {
  assert.ok(orgsOverlap(['Allen Institute for Artificial Intelligence'], ['Ai2']));
  assert.ok(orgsOverlap(['UW'], ['University of Washington Information School']));
  assert.equal(companyVerdict('@allenai', [{ company: 'Allen Institute for AI' }]), 'match');
  assert.equal(companyVerdict('AWS', [{ company: 'Amazon' }]), 'match');
  assert.equal(companyVerdict('Fabrikam', [{ company: 'Contoso' }]), 'other');
});
