/**
 * mloop_update_check tool - Is a newer mloop published, and what updates the installed one
 */

import { z } from 'zod';
import { executeMloop } from '../executor.js';
import { parseCliOutput } from '../utils/parser.js';
import { formatError } from '../utils/errors.js';

export const updateCheckSchema = z.object({});

export type UpdateCheckParams = z.infer<typeof updateCheckSchema>;

export async function updateCheck(_params: UpdateCheckParams): Promise<{ content: Array<{ type: 'text'; text: string }>; isError?: boolean }> {
  try {
    const result = await executeMloop(['update', '--check', '--json']);
    return { content: [{ type: 'text', text: parseCliOutput(result.stdout) }] };
  } catch (error) {
    return { content: [{ type: 'text', text: formatError(error) }], isError: true };
  }
}

export const updateCheckTool = {
  name: 'mloop_update_check',
  description:
    'Ask whether a newer mloop CLI is published: the installed and the latest version, how this copy was installed and the command that ' +
    'updates it, as JSON. It installs nothing - updating is for the person whose machine it is.',
  handler: updateCheck,
};
