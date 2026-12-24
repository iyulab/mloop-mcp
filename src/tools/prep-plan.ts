/**
 * mloop_prep_plan tool - Declaratively edit prep steps in mloop.yaml (policy only).
 *
 * 1:1 bridge to the `mloop prep plan` CLI command. Records preprocessing decisions in
 * mloop.yaml without touching data — statistical fit still happens fold-internally at
 * train time. Returns a structured JSON envelope ({command, model, task, applied, prep,
 * warnings}) where each prep step reports its leakage category and fold-safety, so an
 * agent can decide whether a transform is safe before training.
 */

import { z } from 'zod';
import { executeMloop, buildArgsWithPositional } from '../executor.js';
import { parseCliOutput } from '../utils/parser.js';
import { formatError } from '../utils/errors.js';

export const prepPlanSchema = z.object({
  projectPath: z.string().describe('Path to the MLoop project directory'),
  set: z
    .string()
    .optional()
    .describe('Add/replace a prep step: "type[:method]" (e.g. "normalize:z-score", "drop-duplicates")'),
  columns: z
    .string()
    .optional()
    .describe('Comma-separated target columns for the --set/--remove step (e.g. "a,b")'),
  operator: z.string().optional().describe('filter-rows: which rows stay, compared with value: gt, gte, lt, lte (numbers or dates), eq, neq, contains, not-contains'),
  value: z.string().optional().describe('filter-rows: what the column is compared with (a number, a text, or a date written year first: "2026-08-01"); fill-missing:constant and add-column: the value to write'),
  values: z.string().optional().describe('replace-values: comma-separated cells to replace (e.g. "98,99")'),
  to: z.string().optional().describe('replace-values: what they become (default: a missing value)'),
  format: z.string().optional().describe('parse-datetime, parse-excel-date: the date format'),
  expression: z.string().optional().describe('add-column: "copy:<column>" or "concat:<column>,<column>[,<separator>]"'),
  map: z.string().optional().describe('rename-columns: comma-separated "old:new" names'),
  window: z.string().optional().describe('rolling: how many rows ("7"); resample: how long ("5T", "1H", "1D")'),
  timeColumn: z.string().optional().describe('resample: the column that holds the time'),
  count: z.number().int().optional().describe('sample: how many rows to keep'),
  file: z.string().optional().describe('join-aggregate: the other table, by its path from the project folder'),
  on: z.string().optional().describe('join-aggregate: the column both tables are matched by'),
  aggregates: z.string().optional().describe('join-aggregate: comma-separated "column:function[:output]" to add (e.g. "amount:sum:total")'),
  remove: z.string().optional().describe('Remove prep step(s) of this type'),
  modelName: z.string().optional().describe('Model name in mloop.yaml (default: "default")'),
  list: z.boolean().optional().describe('List the current prep steps'),
});

export type PrepPlanParams = z.infer<typeof prepPlanSchema>;

export async function prepPlan(
  params: PrepPlanParams
): Promise<{ content: Array<{ type: 'text'; text: string }>; isError?: boolean }> {
  try {
    const { projectPath, set, columns, remove, modelName, list, ...options } = params;

    // What a step takes besides its type and columns goes through under the CLI's own names.
    const cliParams: Record<string, unknown> = { ...options };
    if (set) cliParams['set'] = set;
    if (columns) cliParams['columns'] = columns;
    if (remove) cliParams['remove'] = remove;
    if (list) cliParams['list'] = true;
    if (modelName) cliParams['name'] = modelName;
    // Always emit the structured JSON envelope for LLM consumption.
    cliParams['json'] = true;

    const args = buildArgsWithPositional('prep', ['plan'], cliParams);
    const result = await executeMloop(args, { cwd: projectPath });
    const output = parseCliOutput(result.stdout);

    return {
      content: [{ type: 'text', text: output || 'Prep plan updated.' }],
    };
  } catch (error) {
    return {
      content: [{ type: 'text', text: formatError(error) }],
      isError: true,
    };
  }
}

export const prepPlanTool = {
  name: 'mloop_prep_plan',
  description:
    'Declare a preprocessing step in mloop.yaml (policy only — never changes data). ' +
    "Add/replace with set='type[:method]' (+ columns and the options of its type, e.g. " +
    "operator='gte' and value='2026-08-01' for filter-rows; a step that lacks what it needs is refused), remove with remove='type', " +
    'or omit both to list the current plan. Returns a JSON envelope where each step reports its ' +
    'leakage category (preFeaturizer/csvStage/unsupportedLeakageWarn) and fold-safety. ' +
    'Statistical fit happens fold-internally at train time.',
  handler: prepPlan,
};
