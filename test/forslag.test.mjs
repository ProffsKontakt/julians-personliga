import assert from 'node:assert/strict';
import test from 'node:test';
import { minnesordning } from '../lib/analys/underlag.ts';
import { allmannaFragor, tvatta } from '../lib/jarvis/forslag.ts';

const allt = ['kapital', 'foretag', 'kvitton', 'kraft'];
const om = { kapital: /fond|beroende|marknaden|bolag äger/, foretag: /bolaget|målet|leadkälla|fasta|sälj/, kraft: /[Tt]ränar|pass|övning/ };

test('de allmänna frågorna är alltid fyra och handlar om något annat än svaret', () => {
  for (const sida of ['/', '/kapital', '/foretag/mal', '/kvitton', '/kraft', '/samtal']) {
    for (const amne of ['foretag', 'kapital', 'kraft', 'kvitton', 'annat']) {
      for (const finns of [allt, ['kapital'], []]) {
        const f = allmannaFragor({ sida, amne, finns, stallda: [] });
        assert.equal(new Set(f).size, 4, `${sida} ${amne}`);
        if (om[amne]) assert.ok(!f.some((x) => om[amne].test(x)), `${amne}: ${f}`);
      }
    }
  }
});

test('innan något är sagt kommer sidans egna frågor först', () => {
  const f = allmannaFragor({ sida: '/kapital', amne: null, finns: allt, stallda: [] });
  assert.equal(f[0], 'Hur går mina fonder?');
  assert.ok(f.every((x) => om.kapital.test(x)), String(f));
  assert.equal(allmannaFragor({ sida: '/kvitton', amne: null, finns: [], stallda: [] }).length, 4);
});

test('en ställd fråga föreslås inte igen, och en del utan data kommer sist', () => {
  const f = allmannaFragor({ sida: '/kapital', amne: 'foretag', finns: ['kapital'], stallda: ['hur går mina FONDER'] });
  assert.ok(!f.includes('Hur går mina fonder?'));
  assert.ok(!f.some((x) => om.kraft.test(x) || /mat/.test(x)), String(f));
});

test('modellens förslag: numrering, upprepningar och belopp tas bort', () => {
  const rena = (...fragor) => tvatta({ amne: 'foretag', fragor }, ['Hur ser trenden ut?'])?.fragor;
  assert.deepEqual(rena('1. Varför  vände den?', '"Varför vände den?"', 'Hur ser trenden ut', 'Når vi {{mal.1}}?', '28 % av målet, räcker det?'), [
    'Varför vände den?',
    '28 % av målet, räcker det?',
  ]);
  assert.equal(rena('', ' ', 'x'.repeat(200)), undefined);
});

test('tråden som följs upp läses sist, äldst först', () => {
  const r = (...ids) => ids.map((id) => ({ id }));
  const ids = (l) => l.map((x) => x.id).join('');
  assert.equal(ids(minnesordning(r('e', 'd', 'c', 'b', 'a'), r('c', 'a'), 5)), 'bdeac');
  assert.equal(ids(minnesordning(r('e', 'd', 'c'), [], 2)), 'de');
  assert.equal(ids(minnesordning(r('e'), r('5', '4', '3', '2', '1'), 5)), '12345');
});
