// The wall-clock bound a command's own output announces: `onDeadline` hands the caller a function that sets the bound
// from that moment, replacing any bound given up front — how `mloop_train` bounds a search by the budget the CLI says it
// uses, and leaves a fit that uses no budget (deep learning, a forecast) unbounded but for the idle bound.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, chmodSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { executeMloop } from '../build/executor.js';
import { TimeoutError } from '../build/utils/errors.js';
import { trainingTimeout } from '../build/training-run.js';

const dir = mkdtempSync(join(tmpdir(), 'mloop-mcp-deadline-'));
const fake = join(dir, 'mloop');
// Writes a line every 100 ms and ends after FAKE_MS.
writeFileSync(fake, `#!/usr/bin/env node
const t = setInterval(() => process.stdout.write('tick\\n'), 100);
setTimeout(() => { clearInterval(t); process.exit(0); }, Number(process.env.FAKE_MS));
`);
chmodSync(fake, 0o755);

async function run(fakeMs, options) {
  process.env.MLOOP_PATH = fake;
  try {
    return await executeMloop(['train'], { env: { FAKE_MS: String(fakeMs) }, ...options });
  } finally {
    delete process.env.MLOOP_PATH;
  }
}

test('a deadline armed from the output stops the command when it passes', async () => {
  await assert.rejects(
    run(3_000, { onDeadline: (arm) => setTimeout(() => arm(300), 100) }),
    (error) => error instanceof TimeoutError && /300ms/.test(error.message));
});

test('an armed deadline replaces the bound given up front', async () => {
  const result = await run(800, { timeout: 300, onDeadline: (arm) => arm(5_000) });
  assert.equal(result.exitCode, 0);
});

test('without an announcement there is no wall-clock bound', async () => {
  const result = await run(800, { onDeadline: () => undefined });
  assert.equal(result.exitCode, 0);
});

test('a search is bounded by its announced budget plus room for evaluation and saving', () => {
  assert.equal(trainingTimeout(60), 60_000 + 600_000);
  assert.equal(trainingTimeout(3_600), 3_600_000 + 1_800_000);
});
