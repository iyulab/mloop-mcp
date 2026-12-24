// Every task the CLI has can be started through the tools, and the learning options the CLI added for those tasks reach it:
// an agent that cannot name `image-anomaly` or pass `--bank-size` cannot drive a CLI that has them.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, chmodSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { Client } from '@modelcontextprotocol/client';
import { MLOOP_TASKS } from '../build/tasks.js';

const dir = mkdtempSync(join(tmpdir(), 'mloop-mcp-tasks-'));
const fake = join(dir, 'mloop');
const record = join(dir, 'argv.json');
writeFileSync(fake, `#!/usr/bin/env node
require('fs').writeFileSync(${JSON.stringify(record)}, JSON.stringify(process.argv.slice(2)));
process.stdout.write('{}');
`);
chmodSync(fake, 0o755);

async function withClient(fn) {
  const client = new Client({ name: 'tasks-test', version: '0.0.0' });
  await client.connect(new StdioClientTransport({
    command: process.execPath,
    args: [fileURLToPath(new URL('../build/index.js', import.meta.url))],
    env: { ...process.env, MLOOP_PATH: fake },
  }));
  try { return await fn(client); } finally { await client.close(); }
}

const argv = () => JSON.parse(readFileSync(record, 'utf8'));

test('mloop_init starts a project of every task the CLI has', async () => {
  assert.equal(MLOOP_TASKS.length, 16);
  await withClient(async client => {
    for (const task of MLOOP_TASKS) {
      await client.callTool({ name: 'mloop_init', arguments: { projectPath: dir, task } });
      const args = argv();
      assert.equal(args[args.indexOf('--task') + 1], task);
    }
  });
});

test('a task the CLI does not have is refused before the CLI runs', async () => {
  await withClient(async client => {
    writeFileSync(record, '[]');
    const answer = await client.callTool({ name: 'mloop_init', arguments: { projectPath: dir, task: 'telepathy' } });
    assert.ok(answer.isError);
    assert.deepEqual(argv(), []);
  });
});

test('mloop_train passes the image-anomaly, ranking and sampling options as CLI flags', async () => {
  await withClient(async client => {
    await client.callTool({
      name: 'mloop_train',
      arguments: {
        projectPath: dir, dataFile: 'pictures', task: 'image-anomaly', encoder: 'dinov2-small', bankSize: 5000, inputContract: 'norm-v2',
        groupColumn: 'query', maxRows: 1000, samplingStrategy: 'stratified', seed: 7, records: 'data.items', maxTrials: 12,
      },
    });
    const args = argv();
    const value = flag => args[args.indexOf(flag) + 1];
    assert.equal(args[0], 'train');
    assert.equal(value('--task'), 'image-anomaly');
    assert.equal(value('--encoder'), 'dinov2-small');
    assert.equal(value('--bank-size'), '5000');
    assert.equal(value('--input-contract'), 'norm-v2');
    assert.equal(value('--group-column'), 'query');
    assert.equal(value('--max-rows'), '1000');
    assert.equal(value('--sampling-strategy'), 'stratified');
    assert.equal(value('--seed'), '7');
    assert.equal(value('--records'), 'data.items');
    assert.equal(value('--max-trials'), '12');
  });
});

test('mloop_train passes the recommendation columns as --user-column and --item-column, and leaves them out when not given', async () => {
  await withClient(async client => {
    await client.callTool({
      name: 'mloop_train',
      arguments: { projectPath: dir, dataFile: 'ratings.csv', task: 'recommendation', label: 'rating', userColumn: 'who', itemColumn: 'what' },
    });
    let args = argv();
    assert.equal(args[0], 'train');
    assert.equal(args[args.indexOf('--user-column') + 1], 'who');
    assert.equal(args[args.indexOf('--item-column') + 1], 'what');

    await client.callTool({ name: 'mloop_train', arguments: { projectPath: dir, dataFile: 'ratings.csv', task: 'recommendation', label: 'rating' } });
    args = argv();
    assert.ok(!args.includes('--user-column') && !args.includes('--item-column'));
  });
});

test('mloop_train passes splitGroup as --split-group', async () => {
  await withClient(async client => {
    await client.callTool({ name: 'mloop_train', arguments: { projectPath: dir, dataFile: 'pieces.csv', label: 'result', splitGroup: 'lot' } });
    const args = argv();
    assert.equal(args[args.indexOf('--split-group') + 1], 'lot');
  });
});

test('mloop_train passes presentRule as one --present-rule argument', async () => {
  await withClient(async client => {
    await client.callTool({ name: 'mloop_train', arguments: { projectPath: dir, dataFile: 'pieces.csv', label: 'result', presentRule: 'ng if a / b > 0.3 and c == M3' } });
    const args = argv();
    assert.equal(args[args.indexOf('--present-rule') + 1], 'ng if a / b > 0.3 and c == M3');
  });
});

test('mloop_prep_plan passes the options of a step as CLI flags', async () => {
  await withClient(async client => {
    await client.callTool({ name: 'mloop_prep_plan', arguments: { projectPath: dir, set: 'filter-rows', columns: 'work_day', operator: 'gte', value: '2026-08-01' } });
    let args = argv();
    assert.deepEqual(args.slice(0, 2), ['prep', 'plan']);
    assert.equal(args[args.indexOf('--operator') + 1], 'gte');
    assert.equal(args[args.indexOf('--value') + 1], '2026-08-01');
    await client.callTool({ name: 'mloop_prep_plan', arguments: { projectPath: dir, set: 'resample:mean', columns: 'v', timeColumn: 't', window: '1H' } });
    args = argv();
    assert.equal(args[args.indexOf('--time-column') + 1], 't');
  });
});

test('mloop_promote and mloop_rollback pass by as --by, and leave it out when it is not given', async () => {
  await withClient(async client => {
    await client.callTool({ name: 'mloop_promote', arguments: { projectPath: dir, experimentId: 'exp-002', by: 'reviewer@example' } });
    let args = argv();
    assert.equal(args[0], 'promote');
    assert.equal(args[args.indexOf('--by') + 1], 'reviewer@example');

    await client.callTool({ name: 'mloop_rollback', arguments: { projectPath: dir, by: 'reviewer@example' } });
    args = argv();
    assert.equal(args[0], 'rollback');
    assert.equal(args[args.indexOf('--by') + 1], 'reviewer@example');

    await client.callTool({ name: 'mloop_promote', arguments: { projectPath: dir, experimentId: 'exp-002' } });
    assert.ok(!argv().includes('--by'));
    await client.callTool({ name: 'mloop_rollback', arguments: { projectPath: dir } });
    assert.ok(!argv().includes('--by'));
  });
});

test('mloop_train passes epochs as --epochs, and leaves the flag out when it is not given', async () => {
  await withClient(async client => {
    await client.callTool({
      name: 'mloop_train',
      arguments: { projectPath: dir, dataFile: 'pictures', task: 'object-detection', epochs: 2 },
    });
    let args = argv();
    assert.equal(args[0], 'train');
    assert.equal(args[args.indexOf('--epochs') + 1], '2');

    await client.callTool({ name: 'mloop_train', arguments: { projectPath: dir, dataFile: 'pictures', task: 'object-detection' } });
    args = argv();
    assert.ok(!args.includes('--epochs'));
  });
});

test('mloop_train passes ensemble as --ensemble, and leaves the flag out when it is not given', async () => {
  await withClient(async client => {
    await client.callTool({ name: 'mloop_train', arguments: { projectPath: dir, dataFile: 'datasets/train.csv', ensemble: true } });
    let args = argv();
    assert.equal(args[0], 'train');
    assert.ok(args.includes('--ensemble'));

    await client.callTool({ name: 'mloop_train', arguments: { projectPath: dir, dataFile: 'datasets/train.csv' } });
    args = argv();
    assert.ok(!args.includes('--ensemble'));
  });
});

test('mloop_quick_start needs no label for a task that learns without one', async () => {
  await withClient(async client => {
    await client.callTool({ name: 'mloop_quick_start', arguments: { projectPath: join(dir, 'qs'), dataFile: 'pictures', task: 'image-anomaly' } });
    const args = argv();
    assert.equal(args[0], 'train');
    assert.ok(!args.includes('--label'));
  });
});

test('mloop_evaluate and mloop_predict pass the normal-class, records and include-features options', async () => {
  await withClient(async client => {
    await client.callTool({
      name: 'mloop_evaluate',
      arguments: { projectPath: dir, experimentId: 'exp-001', dataFile: 'test-pictures', normalClass: 'fine', records: 'data.items' },
    });
    let args = argv();
    assert.equal(args[args.indexOf('--normal-class') + 1], 'fine');
    assert.equal(args[args.indexOf('--records') + 1], 'data.items');

    await client.callTool({
      name: 'mloop_predict',
      arguments: { projectPath: dir, dataFile: 'p.json', records: 'rows', output: 'out.csv', includeFeatures: false },
    });
    args = argv();
    assert.equal(args[0], 'predict');
    assert.equal(args[args.indexOf('--records') + 1], 'rows');
    assert.equal(args[args.indexOf('--include-features') + 1], 'false');
  });
});

test('mloop_analyze passes a series aspect its column and test options, and no label or model name', async () => {
  await withClient(async client => {
    await client.callTool({
      name: 'mloop_analyze',
      arguments: {
        aspect: 'series', dataFile: 'sensor.csv', projectPath: dir, column: 'temp', maxLag: 24, aroundTrend: true,
        label: 'ignored', modelName: 'ignored',
      },
    });
    const args = argv();
    assert.deepEqual(args.slice(0, 3), ['analyze', 'series', 'sensor.csv']);
    assert.equal(args[args.indexOf('--column') + 1], 'temp');
    assert.equal(args[args.indexOf('--max-lag') + 1], '24');
    assert.ok(args.includes('--around-trend'));
    assert.ok(args.includes('--json'));
    assert.ok(!args.includes('--label') && !args.includes('--name'));
  });
});

test('mloop_threshold passes a guarantee as --guarantee and leaves the flag out when none is given', async () => {
  await withClient(async client => {
    await client.callTool({
      name: 'mloop_threshold',
      arguments: { projectPath: dir, precision: 0.9, guarantee: 0.05, dataFile: 'recheck.csv' },
    });
    const withIt = argv();
    assert.equal(withIt[withIt.indexOf('--guarantee') + 1], '0.05');
    assert.equal(withIt[withIt.indexOf('--precision') + 1], '0.9');

    await client.callTool({ name: 'mloop_threshold', arguments: { projectPath: dir, precision: 0.9, dataFile: 'recheck.csv' } });
    assert.ok(!argv().includes('--guarantee'));
  });
});

test('mloop_analyze still passes the label and model name to the aspects that use them', async () => {
  await withClient(async client => {
    await client.callTool({
      name: 'mloop_analyze',
      arguments: { aspect: 'importance', dataFile: 'train.csv', projectPath: dir, label: 'y', modelName: 'm' },
    });
    const args = argv();
    assert.equal(args[args.indexOf('--label') + 1], 'y');
    assert.equal(args[args.indexOf('--name') + 1], 'm');
    assert.ok(!args.includes('--column'));
  });
});

test('mloop_predict names how its rows were prepared', async () => {
  await withClient(async client => {
    await client.callTool({ name: 'mloop_predict', arguments: { projectPath: dir, dataFile: 'p.csv', inputContract: 'norm-v2' } });
    const args = argv();
    assert.equal(args[0], 'predict');
    assert.equal(args[args.indexOf('--input-contract') + 1], 'norm-v2');
  });
});
