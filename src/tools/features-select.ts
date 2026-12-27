/**
 * mloop_features_select tool - Declare feature include/exclude in mloop.yaml (policy only).
 *
 * 1:1 bridge to the `mloop features select` CLI command. Writes the entries as given under
 * `features:` in mloop.yaml, of one model or of the project, without touching data; training
 * reads them against the columns of its file. Returns a structured JSON envelope
 * ({command, model, applied, features, ignored, warnings}).
 */

import { z } from 'zod';
import { executeMloop, buildArgsWithPositional } from '../executor.js';
import { parseCliOutput } from '../utils/parser.js';
import { formatError } from '../utils/errors.js';

export const featuresSelectSchema = z.object({
  projectPath: z.string().describe('Path to the MLoop project directory'),
  drop: z.string().optional().describe('Columns to exclude from features, comma-separated: names, patterns or @file with one a line (e.g. "id,visits_*,@notes.txt")'),
  keep: z
    .string()
    .optional()
    .describe('The only columns to keep as features, written as for drop (label always kept)'),
  reset: z.boolean().optional().describe('Remove the selection, and every "ignore" override'),
  modelName: z.string().optional().describe('Model name in mloop.yaml (default: "default")'),
  allModels: z.boolean().optional().describe('Declare it for the project: every model without a selection of its own'),
});

export type FeaturesSelectParams = z.infer<typeof featuresSelectSchema>;

export async function featuresSelect(
  params: FeaturesSelectParams
): Promise<{ content: Array<{ type: 'text'; text: string }>; isError?: boolean }> {
  try {
    const { projectPath, drop, keep, reset, modelName, allModels } = params;

    const cliParams: Record<string, unknown> = {};
    if (drop) cliParams['drop'] = drop;
    if (keep) cliParams['keep'] = keep;
    if (reset) cliParams['reset'] = true;
    if (modelName) cliParams['name'] = modelName;
    if (allModels) cliParams['all-models'] = true;
    // Always emit the structured JSON envelope for LLM consumption.
    cliParams['json'] = true;

    const args = buildArgsWithPositional('features', ['select'], cliParams);
    const result = await executeMloop(args, { cwd: projectPath });
    const output = parseCliOutput(result.stdout);

    return {
      content: [{ type: 'text', text: output || 'Feature selection updated.' }],
    };
  } catch (error) {
    return {
      content: [{ type: 'text', text: formatError(error) }],
      isError: true,
    };
  }
}

export const featuresSelectTool = {
  name: 'mloop_features_select',
  description:
    'Declare which columns are features in mloop.yaml (policy only — never changes data). ' +
    "Exclude columns with drop='a,visits_*', keep only certain columns with keep='a,b' (all others " +
    'excluded, label always kept), or clear the selection with reset=true; allModels=true declares it for ' +
    'every model without its own. Returns a JSON envelope with the selection in force (features) and the ' +
    'columns it comes to (ignored).',
  handler: featuresSelect,
};
