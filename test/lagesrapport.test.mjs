import assert from 'node:assert/strict';
import test from 'node:test';
import { form, ordning, PUNKTER } from '../lib/karna/former.ts';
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
    assert.equal(f.length, PUNKTER * 4);
    assert.ok(f.every((v) => Number.isFinite(v) && Math.abs(v) <= 1.25), namn);
  }
});

test('punkter som hör ihop ligger så tätt att linjen inte tonas bort', () => {
  // Motorn släcker bitar som är längre än 0,07, eftersom de annars syns som streck under en formväxling.
  for (const namn of ['klot', 'torn', 'mynt', 'kvitto', 'hantel', 'lampa']) {
    const f = form(namn);
    let langst = 0;
    for (let i = 0; i < PUNKTER - 1; i++) {
      if (f[i * 4 + 3]) langst = Math.max(langst, Math.hypot(...[0, 1, 2].map((k) => f[i * 4 + 4 + k] - f[i * 4 + k])));
    }
    assert.ok(langst < 0.07, `${namn}: ${langst}`);
    assert.equal(f[PUNKTER * 4 - 1], 0, `${namn} slutar med en lös ände`);
  }
  // Grannar ger sig av nästan samtidigt, annars slits linjen sönder på vägen.
  const o = ordning();
  assert.ok(o.every((v, i) => v >= 0 && v <= 1 && (i === 0 || Math.abs(v - o[i - 1]) < 0.02)));
});
