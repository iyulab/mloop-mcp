// Every tool, when mloop cannot start: one JSON document that tells a folder that is not there from a missing mloop, and says what to
// do about it. The server goes on answering.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { Client } from '@modelcontextprotocol/client';

const dir = mkdtempSync(join(tmpdir(), 'mloop-mcp-not-started-'));
const gone = join(dir, 'no such folder');

/** What a tool needs beyond its required arguments to reach the command. */
const more = {
  mloop_promote: { latest: true },
  mloop_feedback: { action: 'list' },
  mloop_runtime: { action: 'list' },
  mloop_encoder: { action: 'list' },
  mloop_embed: { texts: ['a'] },
};

function value(schema) {
  if (schema.enum) return schema.enum[0];
  if (schema.type === 'array') return [value(schema.items ?? {})];
  if (schema.type === 'number' || schema.type === 'integer') return 1;
  if (schema.type === 'boolean') return true;
  return 'x';
}

const client = new Client({ name: 'not-started-test', version: '0.0.0' });
await client.connect(new StdioClientTransport({
  command: process.execPath,
  args: [fileURLToPath(new URL('../build/index.js', import.meta.url))],
  env: { ...process.env, MLOOP_PATH: join(dir, 'no-mloop') },
}));
const { tools } = await client.listTools();

async function errorOf(tool, folder) {
  const { properties, required = [] } = tool.inputSchema;
  const args = { ...Object.fromEntries(required.map(name => [name, value(properties[name])])), ...more[tool.name] };
  for (const name of ['projectPath', 'workingDir', 'parentPath']) if (name in properties) args[name] = folder;
  const answer = await client.callTool({ name: tool.name, arguments: args });
  const text = answer.content[0].text;
  return { text, isError: answer.isError, document: JSON.parse(text) };
}

test('a missing mloop is named with how to install it, by every tool', async () => {
  assert.ok(tools.length > 30);
  for (const tool of tools) {
    const { text, isError, document } = await errorOf(tool, dir);
    assert.equal(isError, true, `${tool.name}: ${text}`);
    assert.match(document.error, /^The mloop command was not found/, `${tool.name}: ${text}`);
    assert.match(document.hint, /dotnet tool install -g mloop/, tool.name);
  }
});

test('a project folder that is not there is named, by every tool that takes one', async () => {
  // These two make the folder.
  const making = ['mloop_init', 'mloop_quick_start'];
  const taking = tools.filter(tool => 'projectPath' in tool.inputSchema.properties && !making.includes(tool.name));
  assert.ok(taking.length > 25);
  for (const tool of taking) {
    const { text, isError, document } = await errorOf(tool, gone);
    assert.equal(isError, true, `${tool.name}: ${text}`);
    assert.equal(document.error, `There is no folder '${gone}'.`, `${tool.name}: ${text}`);
  }
});

test('a call refused before a command runs is JSON too', async () => {
  for (const [name, args] of [
    ['mloop_promote', {}],
    ['mloop_promote', { history: true, latest: true }],
    ['mloop_runtime', { action: 'install' }],
    ['mloop_feedback', { action: 'add' }],
  ]) {
    const tool = tools.find(t => t.name === name);
    const answer = await client.callTool({ name, arguments: 'projectPath' in tool.inputSchema.properties ? { projectPath: dir, ...args } : args });
    assert.equal(answer.isError, true, name);
    assert.ok(JSON.parse(answer.content[0].text).error, name);
  }
});

test.after(() => client.close());
