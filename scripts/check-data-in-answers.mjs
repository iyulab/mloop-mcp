#!/usr/bin/env node
/**
 * Checks what of the data the tools' answers carry against `src/data-in-answers.ts`, with the real CLI.
 *
 * A table whose names and values are marked - every column starts with `qx`, every category with `qv`, and each row holds an
 * id and a word no other row has - goes through the tools of the built server. An answer that carries more than its tool's
 * entry says fails; so does a tool said to show rows, or a summary, that is called here and never does, because a check that
 * cannot see the marks passes in the voice of one that found none.
 *
 * Usage: npm run build && node scripts/check-data-in-answers.mjs [path-to-mloop]   (default: MLOOP_PATH, else mloop on PATH)
 */

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';

const { DATA_IN_ANSWERS } = await import('../build/data-in-answers.js');
const RANK = { nothing: 0, summary: 1, rows: 2 };
/** Said to be a summary for what an error or another setting can name, though a call on this table names nothing. */
const MAY_SHOW_LESS = new Set(['mloop_threshold', 'mloop_calibrate', 'mloop_drift', 'mloop_validate', 'mloop_prep', 'mloop_sample']);

const work = mkdtempSync(join(tmpdir(), 'mloop-mcp-answers-'));
const P = { projectPath: work };
const problems = [];
const seen = {};

let seed = 7;
const next = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
const rows = ['qxid,qxnum,qxcat,qxtext,qxlabel'];
for (let i = 0; i < 300; i++) {
  const x = next();
  rows.push(`qid${i},${(x * 1000).toFixed(5)},${next() < 0.5 ? 'qvred' : 'qvblue'},the operator wrote qword${i} about this part,${next() < (x > 0.5 ? 0.9 : 0.1) ? 'qvyes' : 'qvno'}`);
}
const series = ['qxt,qxseries'];
for (let i = 0; i < 200; i++) series.push(`2026-01-${String(1 + Math.floor(i / 24)).padStart(2, '0')} ${String(i % 24).padStart(2, '0')}:00:00,${(Math.sin(i / 4) * 10 + next()).toFixed(5)}`);
const points = series.slice(1).map(line => line.split(',')[1]);

function carried(text) {
  if (/qid\d+|qword\d+|qactual/.test(text) || points.filter(p => text.includes(p)).length > 5) return 'rows';
  return /qx[a-z]+|qv[a-z]+/.test(text) ? 'summary' : 'nothing';
}

const client = new Client({ name: 'data-in-answers', version: '0.0.0' });
await client.connect(new StdioClientTransport({
  command: process.execPath,
  args: [fileURLToPath(new URL('../build/index.js', import.meta.url))],
  env: { ...process.env, ...(process.argv[2] ? { MLOOP_PATH: process.argv[2] } : {}) },
}));

async function call(name, args, { mayFail = false } = {}) {
  const answer = await client.callTool({ name, arguments: args }, { timeout: 300_000 });
  const text = answer.content.map(c => c.text).join('\n');
  if (answer.isError && !mayFail) problems.push(`${name} failed, so it was not judged: ${text.slice(0, 300)}`);
  const found = carried(text);
  if (RANK[found] > RANK[DATA_IN_ANSWERS[name]]) {
    const mark = text.match(/.{0,60}(?:qid\d+|qword\d+|qactual|qx[a-z]+|qv[a-z]+).{0,40}/)?.[0];
    problems.push(`${name} is said to carry ${DATA_IN_ANSWERS[name]}, and its answer carries ${found}: … ${mark}`);
  }
  if (!(name in seen) || RANK[found] > RANK[seen[name]]) seen[name] = found;
  return text;
}

try {
  mkdirSync(join(work, 'datasets'));
  for (const [file, lines] of [['train', rows], ['test', rows.slice(0, 150)], ['predict', rows.slice(0, 20)], ['series', series]])
    writeFileSync(join(work, 'datasets', `${file}.csv`), lines.join('\n') + '\n');
  const train = { dataFile: 'datasets/train.csv', label: 'qxlabel' };

  // Reading the file needs no project; these do not wait for one another.
  await Promise.all([
    call('mloop_info', { ...P, ...train }),
    call('mloop_info', { ...P, ...train, analyze: true }),
    ...['profile', 'correlation', 'importance', 'outliers', 'distribution'].map(aspect => call('mloop_analyze', { ...P, ...train, aspect })),
    call('mloop_detect', { dataPath: join(work, 'datasets', 'series.csv'), column: 'qxseries' }),
    call('mloop_token', P), call('mloop_encoder', { ...P, action: 'list' }), call('mloop_runtime', { ...P, action: 'list' }),
  ]);

  await call('mloop_init', { ...P, task: 'binary-classification' });
  await call('mloop_train', { ...P, ...train, time: 6, maxTrials: 2 });
  await call('mloop_auto_train', { ...P, dataFile: 'datasets/train.csv', time: 6 });
  await call('mloop_promote', { ...P, experimentId: 'exp-001', force: true });

  const answered = await call('mloop_predict', { ...P, dataFile: 'datasets/predict.csv', log: true });
  await call('mloop_predict', { ...P, dataFile: 'datasets/predict.csv', output: 'predictions/out.csv' });
  const predictionId = JSON.parse(answered).predictions?.[0]?.predictionId;
  await call('mloop_feedback', { action: 'add', ...P, predictionId, value: 'qactual' });

  await Promise.all([
    call('mloop_list', P), call('mloop_status', P), call('mloop_project_overview', P), call('mloop_validate', P),
    call('mloop_compare', { ...P, experiments: ['exp-001', 'exp-002'] }), call('mloop_promote', { ...P, history: true }),
    call('mloop_evaluate', { ...P, dataFile: 'datasets/test.csv', sliceBy: 'qxcat' }), call('mloop_explain', { ...P, dataFile: 'datasets/test.csv' }),
    call('mloop_logs', P), call('mloop_drift', P), call('mloop_trigger', P),
    call('mloop_feedback', { ...P, action: 'list' }), call('mloop_feedback', { ...P, action: 'metrics' }),
    call('mloop_sample', { ...P, action: 'create', dataFile: 'datasets/train.csv', size: 20, output: 'datasets/sample.csv' }),
    call('mloop_export_onnx', { ...P, dataFile: 'datasets/train.csv' }, { mayFail: true }), // free text has no ONNX form; the refusal names the columns
  ]);

  await call('mloop_threshold', { ...P, precision: 0.8, precisionOf: 'qvyes', dataFile: 'datasets/test.csv' }, { mayFail: true });
  await call('mloop_threshold', { ...P, clear: true }, { mayFail: true });
  await call('mloop_calibrate', { ...P, dataFile: 'datasets/test.csv' });
  await call('mloop_features_select', { ...P, drop: 'qxid' });
  await call('mloop_prep_plan', { ...P, set: 'fill-missing:mean', columns: 'qxnum' });
  await call('mloop_prep', { ...P, input: 'datasets/train.csv' });
  await call('mloop_docker', P);
  await call('mloop_rollback', { ...P, to: 'exp-002' }, { mayFail: true });
} finally {
  await client.close();
  rmSync(work, { recursive: true, force: true });
}

for (const [name, found] of Object.entries(seen))
  if (RANK[found] < RANK[DATA_IN_ANSWERS[name]] && !MAY_SHOW_LESS.has(name))
    problems.push(`${name} is said to carry ${DATA_IN_ANSWERS[name]}, and no call here showed more than ${found}: the entry says too much, or this check does not see it`);

const notCalled = Object.keys(DATA_IN_ANSWERS).filter(name => !(name in seen));
console.log(`note: not called here: ${notCalled.join(', ')}`);
if (problems.length > 0) {
  for (const problem of problems) console.error(problem);
  process.exit(1);
}
console.log(`ok - ${Object.keys(seen).length} tools carry no more of the data than src/data-in-answers.ts says`);
