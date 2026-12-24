// The working method is served as it was measured, and the table of what an answer carries names every tool.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { Client } from '@modelcontextprotocol/client';
import { PLAYBOOK, PLAYBOOK_REVISION } from '../build/playbook.js';
import { DATA_IN_ANSWERS } from '../build/data-in-answers.js';

async function withClient(work) {
  const client = new Client({ name: 'playbook-test', version: '0.0.0' });
  await client.connect(new StdioClientTransport({
    command: process.execPath,
    args: [fileURLToPath(new URL('../build/index.js', import.meta.url))],
  }));
  try { return await work(client); } finally { await client.close(); }
}

/** The text of each revision, by hash. A changed text is a new line here, not a changed one. */
const REVISIONS = { 1: '675bb05fde670a431af2ffd035f194e7c0336ea61548dd5f8a2e3bacf9d13da5' };

test('the text is the one its revision names', () => {
  assert.equal(createHash('sha256').update(PLAYBOOK).digest('hex'), REVISIONS[PLAYBOOK_REVISION]);
});

test('the prompt carries the method, what leaves the machine, and the request', async () => {
  await withClient(async client => {
    assert.deepEqual((await client.listPrompts()).prompts.map(p => p.name), ['expert_playbook']);
    const text = async args => (await client.getPrompt({ name: 'expert_playbook', arguments: args })).messages.map(m => m.content.text).join('');
    const asked = await text({ request: 'Which rolls will be sent back?' });
    assert.ok(asked.startsWith(PLAYBOOK));
    assert.match(asked, /# What leaves the machine[\s\S]*`mloop_logs`[\s\S]*# The request\n\nWhich rolls will be sent back\?$/);
    assert.doesNotMatch(await text({}), /# The request/);
  });
});

test('both texts are resources', async () => {
  await withClient(async client => {
    const uris = (await client.listResources()).resources.map(r => r.uri).sort();
    assert.deepEqual(uris, ['mloop://data-in-answers', 'mloop://playbook']);
    assert.equal((await client.readResource({ uri: 'mloop://playbook' })).contents[0].text, PLAYBOOK);
  });
});

test('what an answer carries is written for exactly the listed tools', async () => {
  const listed = await withClient(async client => (await client.listTools()).tools.map(t => t.name));
  assert.deepEqual(Object.keys(DATA_IN_ANSWERS).sort(), listed.sort());
});
