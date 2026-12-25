import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BESLUT, MODEL, SNABB } from '../lib/anthropic.ts';
import { kortCitat } from '../lib/algoritm/beslut.ts';
import { kostnadssteg, summera } from '../lib/modellpris.ts';

const u = (input_tokens, output_tokens, o = {}) => ({ input_tokens, output_tokens, ...o });
const nara = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} är inte ${b}`);

test('varje modell som används har ett pris, och en okänd stoppar', () => {
  for (const m of [MODEL, SNABB, BESLUT]) assert.ok(kostnadssteg('x', m, u(1_000, 10)).kostnad > 0);
  assert.throws(() => kostnadssteg('x', 'en-annan', u(1, 1)), /en-annan saknas/);
});

test('token, minne och sökningar räknas var för sig', () => {
  nara(kostnadssteg('x', 'claude-opus-5-6', u(20_000, 5_000)).kostnad, 0.08 + 0.1);
  const s = kostnadssteg('x', 'claude-opus-5', u(100_000, 0, { cache_creation_input_tokens: 40_000, cache_read_input_tokens: 200_000, server_tool_use: { web_search_requests: 7 } }));
  nara(s.kostnad, 0.5 + 0.25 + 0.1 + 0.07);
  assert.deepEqual([s.in, s.sokningar], [340_000, 7]);
});

test('en lång fråga till den billiga modellen får det högre priset', () => {
  nara(kostnadssteg('x', SNABB, u(100_000, 1_000)).kostnad, 0.01 + 0.0005);
  nara(kostnadssteg('x', SNABB, u(100_001, 1_000)).kostnad, 0.0500005 + 0.0025);
});

test('en sökare som återupptagits blir en rad', () => {
  const rader = summera([kostnadssteg('A', SNABB, u(10, 1)), kostnadssteg('B', SNABB, u(5, 1)), kostnadssteg('A', SNABB, u(10, 2))]);
  assert.deepEqual(rader.map((r) => [r.steg, r.in, r.ut]), [['A', 20, 3], ['B', 5, 1]]);
});

test('ett långt citat kortas', () => {
  assert.equal(kortCitat(' Vinsten\n steg. '), 'Vinsten steg.');
  assert.equal(kortCitat('a'.repeat(900)).length, 401);
});
