import assert from 'node:assert/strict';
import { test } from 'node:test';
import { internSokvag } from '../lib/omdirigering.ts';

const APP = 'https://jarvis.example';

for (const [in_, ut] of [
  ['/', '/'],
  ['/foretag', '/foretag'],
  ['/kapital?vy=bolag#topp', '/kapital?vy=bolag#topp'],
  [null, '/'],
  ['', '/'],
  ['foretag', '/'],
]) {
  test(`${JSON.stringify(in_)} ger ${ut}`, () => assert.equal(internSokvag(in_), ut));
}

for (const elak of [
  'https://evil.example',
  '//evil.example',
  '/\\evil.example',
  '/\\/evil.example',
  '/\t/evil.example',
  '/\n/evil.example',
  '/.//evil.example',
  '/x/..//evil.example',
  '/./\\evil.example',
  'javascript:alert(1)',
  '//[',
]) {
  test(`${JSON.stringify(elak)} stannar i appen`, () => {
    assert.equal(new URL(internSokvag(elak), APP).origin, APP);
  });
}
