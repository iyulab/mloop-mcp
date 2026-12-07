/**
 * Error handling utilities for mloop-mcp
 */

/**
 * Remove ANSI escape codes from string
 */
export function stripAnsi(text: string): string {
  // eslint-disable-next-line no-control-regex
  return text.replace(/\x1B\[[0-9;]*[a-zA-Z]/g, '');
}

/**
 * Custom error for CLI execution failures
 */
export class CliExecutionError extends Error {
  constructor(
    message: string,
    public readonly exitCode: number,
    public readonly stdout: string,
    public readonly stderr: string,
    /** What to do about it, said before the CLI's own output — an older CLI than this server's tools need, for one. */
    public readonly hint?: string
  ) {
    super(message);
    this.name = 'CliExecutionError';
  }
}

/**
 * Custom error for timeout
 */
export class TimeoutError extends Error {
  constructor(
    message: string,
    public readonly timeoutMs: number
  ) {
    super(message);
    this.name = 'TimeoutError';
  }
}

/**
 * The request a command ran for was cancelled, and the command was stopped.
 */
export class CancelledError extends Error {
  constructor() {
    super('Cancelled: the request was cancelled and the command stopped');
    this.name = 'CancelledError';
  }
}

/** The end of a long output: where a command stopped is in its last lines, and an agent pays for every line it is sent. */
const OUTPUT_TAIL = 2000;
const tail = (text: string): string => (text.length <= OUTPUT_TAIL ? text : `… ${text.slice(-OUTPUT_TAIL)}`);

/** The one JSON document in `text`, or undefined. */
function jsonDocument(text: string): object | undefined {
  if (!text.startsWith('{') && !text.startsWith('[')) return undefined;
  try {
    return JSON.parse(text) as object;
  } catch {
    return undefined;
  }
}

/**
 * The error as the caller reads it: one JSON document. A command asked for --json that fails with a structured answer
 * (validate's errors, a refused promotion) says so on stdout, and that answer is passed on; the console text on stderr
 * repeats it for a person. Any other failure is `{ error, hint?, output? }`.
 */
export function formatError(error: unknown): string {
  return JSON.stringify(errorAnswer(error));
}

/**
 * The error of one step, for the answer of a tool that runs several: `error` is always the reason as text, also when the command
 * answered with a document of its own (`info` and `validate` list theirs under `errors`).
 */
export function stepError(error: unknown): { error: string; hint?: string; output?: string } {
  const { error: reason, errors, hint, output } = errorAnswer(error) as { error?: unknown; errors?: unknown; hint?: string; output?: string };
  const said = typeof reason === 'string' ? reason : Array.isArray(errors) ? errors.map(String).join('\n') : '';
  return {
    error: said || (error instanceof Error ? error.message : String(error)),
    ...(hint && { hint }),
    ...(output && { output }),
  };
}

function errorAnswer(error: unknown): object {
  if (error instanceof CliExecutionError) {
    const stdout = stripAnsi(error.stdout).trim();
    const stderr = stripAnsi(error.stderr).trim();
    // No exit code (-1): mloop did not start, or a signal stopped it — what it printed is no answer, however complete it looks.
    const answer = error.exitCode < 0 ? undefined : jsonDocument(stdout);
    if (answer !== undefined) return error.hint && !Array.isArray(answer) ? { ...answer, hint: error.hint } : answer;
    const output = [stderr, stdout].filter(Boolean).map(tail).join('\n');
    return {
      error: error.message,
      ...(error.hint && { hint: error.hint }),
      ...(output && { output }),
    };
  }

  const message = error instanceof Error ? error.message : String(error);
  return { error: error instanceof TimeoutError ? `Timeout: ${message}` : message };
}

/** A call refused before any command runs, in the form every other error has. */
export function refusal(message: string): { content: Array<{ type: 'text'; text: string }>; isError: true } {
  return { content: [{ type: 'text', text: formatError(new Error(message)) }], isError: true };
}
