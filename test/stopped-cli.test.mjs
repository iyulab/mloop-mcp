// A CLI ended by a signal (an out-of-memory killer, a `kill`, a container stopping) is a failure that says so — not a
// success holding whatever it printed before it was stopped.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, chmodSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { executeMloop } from '../build/executor.js';
import { CliExecutionError } from '../build/utils/errors.js';
import { formatError } from '../build/utils/errors.js';

const dir = mkdtempSync(join(tmpdir(), 'mloop-mcp-stopped-'));
const fake = join(dir, 'mloop');
writeFileSync(fake, `#!/usr/bin/env node
process.stdout.write('{"experiments":[\\n');
process.kill(process.pid, 'SIGKILL');
`);
chmodSync(fake, 0o755);

test('a CLI killed by a signal is a failure naming the signal, not a success with its cut output', { skip: process.platform === 'win32' && 'signals are POSIX' }, async () => {
  process.env.MLOOP_PATH = fake;
  try {
    await assert.rejects(executeMloop(['list', '--json']), (error) => {
      assert.ok(error instanceof CliExecutionError);
      assert.match(error.message, /stopped by SIGKILL/);
      assert.match(JSON.parse(formatError(error)).error, /^mloop was stopped by SIGKILL/);
      return true;
    });
  } finally {
    delete process.env.MLOOP_PATH;
  }
});
