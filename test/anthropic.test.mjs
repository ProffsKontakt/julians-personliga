import assert from 'node:assert/strict';
import { test } from 'node:test';
import Anthropic from '@anthropic-ai/sdk';
import { client, errorResponse } from '../lib/anthropic.ts';

process.env.ANTHROPIC_API_KEY = 'prov';
const huvud = async () => (await client().buildRequest({ method: 'post', path: '/v1/messages' })).req.headers.get('anthropic-workspace-id');

test('bara ett riktigt workspace-id skickas till Anthropic', async () => {
  for (const v of ['', 'Default', '"wrkspc_01Ab"', undefined]) {
    if (v === undefined) delete process.env.ANTHROPIC_WORKSPACE_ID;
    else process.env.ANTHROPIC_WORKSPACE_ID = v;
    assert.equal(await huvud(), null, String(v));
  }
  process.env.ANTHROPIC_WORKSPACE_ID = ' wrkspc_01Ab ';
  assert.equal(await huvud(), 'wrkspc_01Ab');
});

test('felet säger om id:t saknas, är ogiltigt eller hör till en annan nyckel', async (t) => {
  t.mock.method(console, 'error', () => {});
  const fel = (status, message) => Anthropic.APIError.generate(status, { error: { message } }, undefined, new Headers());
  const text = async (e) => (await errorResponse(e).json()).message;
  const utan = fel(400, 'This API key is not scoped to a workspace, so this request must include the anthropic-workspace-id header');
  delete process.env.ANTHROPIC_WORKSPACE_ID;
  assert.match(await text(utan), /saknas i Vercel/);
  process.env.ANTHROPIC_WORKSPACE_ID = 'Default';
  assert.match(await text(utan), /inte ett giltigt id/);
  assert.match(await text(fel(404, 'Workspace `x` not found.')), /hör inte ihop med nyckeln/);
});
