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
  values: z.string().optional().describe('replace-values: comma-separated cells to replace; a number stands for every spelling of it, 99 is also 99.0 (e.g. "98,99")'),
  to: z.string().optional().describe('replace-values: what they become (default: a missing value)'),
  remove: z.string().optional().describe('Remove prep step(s) of this type'),
  modelName: z.string().optional().describe('Model name in mloop.yaml (default: "default")'),
  list: z.boolean().optional().describe('List the current prep steps'),
});

export type PrepPlanParams = z.infer<typeof prepPlanSchema>;

export async function prepPlan(
  params: PrepPlanParams
): Promise<{ content: Array<{ type: 'text'; text: string }>; isError?: boolean }> {
  try {
    const { projectPath, set, columns, values, to, remove, modelName, list } = params;

    const cliParams: Record<string, unknown> = {};
    if (set) cliParams['set'] = set;
    if (columns) cliParams['columns'] = columns;
    if (values !== undefined) cliParams['values'] = values;
    if (to !== undefined) cliParams['to'] = to;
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
    "Add/replace with set='type[:method]' (+ optional columns), remove with remove='type', " +
    "make codes that stand for «unknown» missing with set='replace-values', columns and values, " +
    'or omit both to list the current plan. Returns a JSON envelope where each step reports its ' +
    'leakage category (preFeaturizer/csvStage/unsupportedLeakageWarn) and fold-safety. ' +
    'Statistical fit happens fold-internally at train time.',
  handler: prepPlan,
};
