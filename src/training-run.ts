/**
 * Runs `mloop train --json` for a tool call: its events become the call's progress notifications, cancelling the call
 * stops the run, and the answer is the run's own result rather than its console text.
 */

import type { ServerContext } from '@modelcontextprotocol/server';
import { executeMloop } from './executor.js';
import { read } from './cli-fields.js';
import { CliExecutionError, formatError } from './utils/errors.js';

/** One line of `mloop train --json`: phase · trial · warning · result · promotion · analysis · script · error. */
interface TrainEvent {
  event: string;
  [key: string]: unknown;
}

/**
 * What a finished run answers: the `result` event, the `promotion` event (whether it went to production, and why not),
 * and the warnings it raised on the way. `promotion` is null from a CLI older than the event.
 *
 * A run that only checks the data (`--analyze-data`) trains nothing and has no `result`: it answers with `analysis`
 * (the findings, an empty list when there were none) and, with `--generate-script`, `script` (the path it wrote). Both
 * are null from a CLI older than those events, whose `--analyze-data --json` said nothing at all.
 */
export interface TrainingOutcome {
  result: TrainEvent | null;
  promotion: TrainEvent | null;
  analysis: TrainEvent | null;
  script: TrainEvent | null;
  warnings: string[];
}

/** How often trial progress is sent at most — a search can finish dozens of trials a second. */
const PROGRESS_INTERVAL_MS = 1_000;

/**
 * The wall-clock bound of a search that announced its time budget, counted from that announcement: the budget plus room
 * for evaluation and saving. It is armed only when the run says it searches within a budget (`phase: main` with
 * `timeLimitSec`): a deep-learning fit trains its epochs, a forecast or a recommendation fits once, and none of them is
 * shortened by `time` — bounding them by it stopped a healthy fit (a 10-epoch text model given `time: 60` was killed
 * at 11 minutes). Before the announcement, and for a run that never makes one, only the idle bound applies.
 */
export function trainingTimeout(timeLimitSeconds: number): number {
  return timeLimitSeconds * 1000 + Math.max(600_000, timeLimitSeconds * 500);
}

/**
 * Runs `args` (a `train` command line without `--json`) in `cwd`. Progress is sent only when the caller asked for it
 * with a progress token. Its value counts the notifications — the protocol wants it to rise with every one, which
 * elapsed time rounded to a readable step does not, and a run's end is not known ahead of it (a budget is not a
 * deadline: loading, evaluation and saving come after) — and its message says what happened and the time so far.
 */
export async function runTraining(
  args: string[],
  cwd: string,
  timeSeconds: number | undefined,
  ctx?: ServerContext,
): Promise<TrainingOutcome> {
  const token = ctx?.mcpReq._meta?.progressToken;
  const started = Date.now();
  let lastSent = 0;
  let sent = 0;
  let trials = 0;
  const warnings: string[] = [];
  let result: TrainEvent | null = null;
  let promotion: TrainEvent | null = null;
  let analysis: TrainEvent | null = null;
  let script: TrainEvent | null = null;

  const progress = (message: string, force: boolean) => {
    if (token === undefined || ctx === undefined) return;
    const now = Date.now();
    if (!force && now - lastSent < PROGRESS_INTERVAL_MS) return;
    lastSent = now;
    void ctx.mcpReq.notify({
      method: 'notifications/progress',
      params: {
        progressToken: token,
        progress: ++sent,
        message: `${message} · ${elapsed(now - started)}${timeSeconds !== undefined ? ` of a ${timeSeconds} s budget` : ''}`,
      },
    }).catch(() => undefined);
  };

  let armDeadline: ((ms: number) => void) | undefined;

  const onLine = (line: string) => {
    const event = parse(line);
    if (!event) return;
    switch (read(event, 'train', 'event')) {
      case 'phase': {
        progress(`phase ${String(read(event, 'train#phase', 'phase'))}`, true);
        const budget = read(event, 'train#phase', 'timeLimitSec');
        if (typeof budget === 'number' && budget > 0) armDeadline?.(trainingTimeout(budget));
        break;
      }
      case 'trial': {
        trials++;
        // Which score is best is the CLI's judgment (a metric's direction); the line reports this trial's.
        const score = read(event, 'train#trial', 'value');
        const value = typeof score === 'number' ? ` ${String(read(event, 'train#trial', 'metric'))} ${score.toFixed(4)}` : '';
        progress(`trial ${trials}: ${String(read(event, 'train#trial', 'trainer') ?? '').replace(/ \(.*$/, '')}${value}`, false);
        break;
      }
      case 'warning':
        warnings.push(String(read(event, 'train#warning', 'message') ?? ''));
        break;
      case 'result':
        result = event;
        break;
      case 'promotion':
        promotion = event;
        break;
      case 'analysis':
        analysis = event;
        break;
      case 'script':
        script = event;
        break;
    }
  };

  try {
    await executeMloop([...args, '--json'], {
      cwd,
      onStdoutLine: onLine,
      onDeadline: (arm) => { armDeadline = arm; },
    });
  } catch (error) {
    // The run says why it failed as error events; the console text on stderr repeats them for a person.
    if (error instanceof CliExecutionError) {
      const reasons = error.stdout.split('\n').map(parse)
        .filter((e): e is TrainEvent => read(e, 'train', 'event') === 'error')
        .map(e => String(read(e, 'train#error', 'message') ?? ''));
      if (reasons.length > 0) throw new Error(reasons.join('\n'));
    }
    throw new Error(formatError(error));
  }
  return { result, promotion, analysis, script, warnings };
}

function parse(line: string): TrainEvent | null {
  if (!line.startsWith('{')) return null;
  try {
    const value = JSON.parse(line) as unknown;
    return typeof value === 'object' && value !== null && read(value, 'train', 'event') !== undefined ? value as TrainEvent : null;
  } catch {
    return null;
  }
}

function elapsed(ms: number): string {
  return `${(ms / 1000).toFixed(1)} s`;
}
