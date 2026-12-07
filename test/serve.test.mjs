// mloop_serve against a stand-in for `mloop` (MLOOP_PATH): the call returns once /health answers and the server keeps
// running after it; a server that exits first is reported with its output.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, chmodSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { Client } from '@modelcontextprotocol/client';

const dir = mkdtempSync(join(tmpdir(), 'mloop-mcp-serve-'));
const fake = join(dir, 'mloop');
writeFileSync(fake, `#!/usr/bin/env node
const port = Number(process.argv[process.argv.indexOf('--port') + 1]);
if (process.env.FAKE_MODE === 'usage') { console.error('--port takes a number from 0 to 65535, not 99999.\\n\\nDescription:\\n' + '  x\\n'.repeat(60)); process.exit(1); }
if (process.env.FAKE_MODE === 'fail') { console.error('Starting\\nError: No production model for default\\nTip: Promote one'); process.exit(1); }
setTimeout(() => require('http').createServer((q, s) => { s.end(q.url === '/health' ? 'ok' : ''); }).listen(port, '127.0.0.1'), 700);
`);
chmodSync(fake, 0o755);

async function open(env) {
  const client = new Client({ name: 'serve-test', version: '0.0.0' });
  await client.connect(new StdioClientTransport({
    command: process.execPath,
    args: [fileURLToPath(new URL('../build/index.js', import.meta.url))],
    env: { ...process.env, MLOOP_PATH: fake, ...env },
  }));
  return client;
}

test('returns once /health answers, and the server outlives the call', async () => {
  const port = 41000 + Math.floor(Math.random() * 2000);
  const client = await open({});
  let pid;
  try {
    const answer = await client.callTool({ name: 'mloop_serve', arguments: { projectPath: dir, port } });
    assert.ok(!answer.isError, answer.content[0].text);
    const started = JSON.parse(answer.content[0].text);
    pid = started.pid;
    assert.equal(started.url, `http://127.0.0.1:${port}`);
    await client.close();
    assert.equal((await fetch(`${started.url}/health`)).ok, true, 'still serving after the MCP server closed');
    const second = await open({});
    try {
      const taken = await second.callTool({ name: 'mloop_serve', arguments: { projectPath: dir, port } });
      assert.equal(taken.isError, true, 'the server already there is not the one asked for');
      assert.match(JSON.parse(taken.content[0].text).error, /already answers at/);
    } finally {
      await second.close();
    }
  } finally {
    if (pid) process.kill(-pid, 'SIGTERM');
  }
});

test('a server that exits first is an error that carries its output', async () => {
  const client = await open({ FAKE_MODE: 'fail' });
  try {
    const answer = await client.callTool({ name: 'mloop_serve', arguments: { projectPath: dir, port: 43999 } });
    assert.equal(answer.isError, true);
    const { error, hint, output } = JSON.parse(answer.content[0].text);
    assert.match(error, /exited \(code 1\) before answering .*: No production model for default$/);
    assert.equal(hint, 'Promote one');
    assert.match(output, /No production model/);
  } finally {
    await client.close();
  }
});

test('an option the server refuses is named in the error, above the usage text', async () => {
  const client = await open({ FAKE_MODE: 'usage' });
  try {
    const answer = await client.callTool({ name: 'mloop_serve', arguments: { projectPath: dir, port: 99999 } });
    assert.match(JSON.parse(answer.content[0].text).error, /: --port takes a number from 0 to 65535, not 99999\.$/);
  } finally {
    await client.close();
  }
});
