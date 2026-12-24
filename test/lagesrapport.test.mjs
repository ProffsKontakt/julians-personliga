import assert from 'node:assert/strict';
import test from 'node:test';
import { form, PUNKTER } from '../lib/karna/former.ts';
import { lagesrapport } from '../lib/lagesrapport.ts';

const lugnt = {
  harForetag: true,
  manaden: { fastaKostnader: 1000 },
  totalt: { ejFakturerat: 0, pipelineUtanSannolikhetAntal: 0 },
  innehav: 3,
  glomd: null,
  utanKurs: 0,
  dagarSedanPass: 1,
  kr: (n) => `${n} kr`,
};

test('säger ingenting när inget kräver något', () => {
  assert.deepEqual(lagesrapport(lugnt), []);
});

test('hittar inte på något om delar utan underlag', () => {
  const tom = { ...lugnt, harForetag: false, manaden: { fastaKostnader: 0 }, innehav: 0, dagarSedanPass: null };
  assert.deepEqual(lagesrapport(tom), []);
});

test('pengar först, och aldrig fler än tre', () => {
  const allt = lagesrapport({
    ...lugnt,
    manaden: { fastaKostnader: 0 },
    totalt: { ejFakturerat: 5000, pipelineUtanSannolikhetAntal: 1 },
    utanKurs: 2,
    dagarSedanPass: 9,
  });
  assert.equal(allt.length, 3);
  assert.equal(allt[0].text, '5000 kr är vunnet men inte fakturerat');
});

test('varje form har lika många punkter och ryms i scenen', () => {
  for (const namn of ['klot', 'torn', 'mynt', 'kvitto', 'hantel', 'lampa']) {
    const f = form(namn);
    assert.equal(f.length, PUNKTER * 3);
    assert.ok(f.every((v) => Number.isFinite(v) && Math.abs(v) <= 1.25), namn);
  }
});
