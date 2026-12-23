import assert from 'node:assert/strict';
import { test } from 'node:test';
import { csp } from '../lib/csp.ts';
import { behoverKod } from '../lib/tvafaktor.ts';

const token = (o) => `x.${Buffer.from(JSON.stringify(o)).toString('base64url')}.y`;
const PA = [{ status: 'verified' }];

test('kod krävs bara när en bekräftad faktor finns och sessionen inte visat koden', () => {
  assert.equal(behoverKod(undefined, token({ aal: 'aal1' })), false);
  assert.equal(behoverKod([{ status: 'unverified' }], token({ aal: 'aal1' })), false);
  assert.equal(behoverKod(PA, token({ aal: 'aal1' })), true);
  assert.equal(behoverKod(PA, token({ aal: 'aal2', namn: 'åäö?>' })), false);
});

test('en trasig eller saknad token släpps aldrig förbi', () => {
  for (const t of [undefined, '', 'skräp', 'a.b.c', token({})]) assert.equal(behoverKod(PA, t), true);
});

test('CSP tillåter inga skript utan engångskod och bara Supabase utanför oss själva', () => {
  const p = csp('N', 'https://x.supabase.co/', false);
  const skript = p.split('; ').find((d) => d.startsWith('script-src'));
  assert.ok(!/unsafe|https:/.test(skript));
  assert.match(p, /connect-src 'self' https:\/\/x\.supabase\.co(;|$)/);
  assert.match(p, /frame-ancestors 'none'/);
});
