// A command that fails on an option the installed CLI does not know says, when that CLI is older than the one this
// server's tools are checked against, that it is older and how to update — not only the parse error, which sent callers
// to rewrite their arguments. A CLI that is not older, or an error of another kind, gets no such line.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, chmodSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { executeMloop, compareVersions } from '../build/executor.js';
import { formatError } from '../build/utils/errors.js';
import { checkedCliVersion } from '../build/package-info.js';

function cli(version, stderr, stdout = '') {
  const dir = mkdtempSync(join(tmpdir(), 'mloop-mcp-older-'));
  const fake = join(dir, 'mloop');
  writeFileSync(fake, `#!/usr/bin/env node
if (process.argv[2] === '--version') { console.log(${JSON.stringify(version + '+abc123')}); process.exit(0); }
process.stdout.write(${JSON.stringify(stdout)});
process.stderr.write(${JSON.stringify(stderr)});
process.exit(1);
`);
  chmodSync(fake, 0o755);
  return fake;
}

async function failure(fake) {
  process.env.MLOOP_PATH = fake;
  try {
    await executeMloop(['drift', '--json']);
  } catch (error) {
    return formatError(error);
  } finally {
    delete process.env.MLOOP_PATH;
  }
  throw new Error('the command did not fail');
}

test('an older CLI that does not know an option is named, with the update command', async () => {
  const text = await failure(cli('0.38.0', "Unrecognized command or argument '--json'.\n"));
  assert.match(text, new RegExp(`installed mloop is 0\\.38\\.0; this server's tools are checked against ${checkedCliVersion.replaceAll('.', '\\.')}`));
  assert.match(text, /dotnet tool update -g mloop/);
  assert.match(text, /Unrecognized command or argument/);
});

test('the note is kept beside the JSON the CLI answers the parse error with', async () => {
  const parseError = "Unrecognized command or argument '--portable'.";
  const answer = JSON.parse(await failure(cli('0.38.0', parseError + '\n', JSON.stringify({ error: parseError }))));
  assert.equal(answer.error, parseError);
  assert.match(answer.hint, /installed mloop is 0\.38\.0.*dotnet tool update -g mloop/);
});

test('a CLI as new as the checked one gets no such line', async () => {
  const text = await failure(cli(checkedCliVersion, "Unrecognized command or argument '--nope'.\n"));
  assert.doesNotMatch(text, /installed mloop is/);
});

test('another failure of an older CLI gets no such line', async () => {
  const text = await failure(cli('0.38.0', 'Error: Label column nope not found\n'));
  assert.doesNotMatch(text, /installed mloop is/);
});

test('versions order by number, not by text', () => {
  assert.equal(compareVersions('0.9.0', '0.10.0'), -1);
  assert.equal(compareVersions('0.54.1', '0.54.1'), 0);
  assert.equal(compareVersions('1.0.0', '0.99.9'), 1);
});
