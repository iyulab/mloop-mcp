// What a tool that runs several commands says about the one that failed: `error` is text, whatever shape the command answered in.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CliExecutionError, stepError } from '../build/utils/errors.js';

const failed = (stdout, hint) => new CliExecutionError('mloop exited with code 1', 1, stdout, '', hint);

test('the reason is text under error', () => {
  assert.deepEqual(stepError(failed('{"error":"no label"}', 'update')), { error: 'no label', hint: 'update' });
  assert.deepEqual(stepError(failed('{"dataFile":"a.csv","errors":["File not found: a.csv"]}')), { error: 'File not found: a.csv' });
  assert.deepEqual(stepError(failed('{"valid":false,"errors":[]}')), { error: 'mloop exited with code 1' });
  assert.deepEqual(stepError(failed('not json')), { error: 'mloop exited with code 1', output: 'not json' });
  assert.deepEqual(stepError(new Error('Label column not found')), { error: 'Label column not found' });
});
