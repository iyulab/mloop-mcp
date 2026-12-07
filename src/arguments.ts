/**
 * The arguments of a tool call, checked here rather than by the SDK: it answers a wrong one as plain text, and a caller reads every
 * other error of these tools as JSON.
 */

import type { z } from 'zod';
import { CliExecutionError, formatError } from './utils/errors.js';

/** `schema` as `tools/list` shows it, accepting anything: {@link checkArguments} decides. */
export function published<T extends z.ZodObject>(schema: T): T {
  const standard = schema['~standard'];
  return new Proxy(schema, {
    get: (target, key) => key === '~standard' ? { ...standard, validate: (value: unknown) => ({ value }) } : Reflect.get(target, key, target),
  });
}

/** The arguments as the tool reads them, or the refusal that names each wrong one. */
export function checkArguments(tool: string, schema: z.ZodObject, given: unknown): { args: Record<string, unknown> } | { refused: string } {
  const read = schema.safeParse(given ?? {});
  if (read.success) return { args: read.data };
  const names = Object.keys(schema.shape);
  const problems = read.error.issues.map(issue => {
    if (issue.code === 'unrecognized_keys') return `it has no argument ${issue.keys.map(key => `'${key}'`).join(', ')}`;
    const name = issue.path.join('.');
    const missing = issue.path.length === 1 && (given as Record<string, unknown> | undefined)?.[name] === undefined;
    return missing ? `it needs '${name}'` : `'${name}': ${issue.message}`;
  });
  return {
    refused: formatError(new CliExecutionError(`${tool} was not run: ${problems.join('; ')}.`, -1, '', '', `Its arguments are ${names.join(', ')}.`)),
  };
}
