/**
 * CLI subprocess executor for mloop commands
 */

import { execFile, spawn, type ChildProcess } from 'child_process';
import { AsyncLocalStorage } from 'node:async_hooks';
import { openSync, closeSync, statSync } from 'node:fs';
import { CancelledError, CliExecutionError, TimeoutError } from './utils/errors.js';
import { checkedCliVersion } from './package-info.js';

export interface ExecuteOptions {
  /** Working directory for command execution */
  cwd?: string;
  /**
   * Wall-clock bound in milliseconds; none by default — how long a command takes follows its data, and the caller
   * can cancel (see `signal`).
   */
  timeout?: number | null;
  /**
   * Stops the command when it has written nothing for this long, in milliseconds (default 20 minutes) — what tells a
   * stalled command from a long one.
   */
  idleTimeout?: number;
  /** Stops the command when aborted; defaults to the signal of the tool call being answered ({@link withRequestSignal}). */
  signal?: AbortSignal;
  /** Called with each complete line the command writes to stdout, as it arrives. */
  onStdoutLine?: (line: string) => void;
  /**
   * Receives, as the command starts, a function that sets its wall-clock bound from now on (replacing {@link timeout}) —
   * for a bound the command's own output announces, such as the time budget `mloop train --json` says it searches within.
   */
  onDeadline?: (arm: (ms: number) => void) => void;
  /** Environment variables to pass */
  env?: Record<string, string>;
}

export interface ExecuteResult {
  stdout: string;
  stderr: string;
  exitCode: number;
}

const DEFAULT_IDLE_TIMEOUT = 20 * 60_000;

const requestSignal = new AsyncLocalStorage<AbortSignal>();

/**
 * Runs `work` with `signal` as the cancellation of every command it executes — the server wraps each tool call in the
 * call's own signal, so cancelling a call stops the command it is waiting on, whichever tool runs it.
 */
export function withRequestSignal<T>(signal: AbortSignal, work: () => Promise<T>): Promise<T> {
  return requestSignal.run(signal, work);
}

/**
 * Get the mloop executable path.
 * Uses MLOOP_PATH environment variable if set, otherwise defaults to 'mloop'.
 */
function getMloopPath(): string {
  return process.env['MLOOP_PATH'] || 'mloop';
}

/**
 * Execute mloop CLI command
 *
 * @param args - Arguments to pass to mloop command
 * @param options - Execution options
 * @returns Promise resolving to execution result
 * @throws CliExecutionError if command fails
 * @throws TimeoutError if command times out
 */
export async function executeMloop(
  args: string[],
  options: ExecuteOptions = {}
): Promise<ExecuteResult> {
  const { cwd, timeout = null, idleTimeout = DEFAULT_IDLE_TIMEOUT, onStdoutLine, onDeadline, env } = options;
  const signal = options.signal ?? requestSignal.getStore();

  if (signal?.aborted) throw new CancelledError();

  return new Promise((resolve, reject) => {
    const proc = spawnMloop(args, cwd, env, ['pipe', 'pipe', 'pipe']);

    let stdout = '';
    let stderr = '';
    let pending = '';
    let killed = false;

    const stop = (error: Error) => {
      if (killed) return;
      killed = true;
      clearTimers();
      killTree(proc.pid);
      reject(error);
    };

    let timeoutId: ReturnType<typeof setTimeout> | undefined;
    const arm = (ms: number) => {
      clearTimeout(timeoutId);
      timeoutId = setTimeout(() => stop(new TimeoutError(`Command timed out after ${ms}ms`, ms)), ms);
    };
    if (timeout != null) arm(timeout);
    onDeadline?.((ms) => { if (!killed) arm(ms); });
    let idleId: ReturnType<typeof setTimeout> | undefined;
    const touch = () => {
      if (idleTimeout === undefined) return;
      clearTimeout(idleId);
      idleId = setTimeout(
        () => stop(new TimeoutError(`Command wrote nothing for ${idleTimeout}ms`, idleTimeout)), idleTimeout);
    };
    const onAbort = () => stop(new CancelledError());
    const clearTimers = () => {
      clearTimeout(timeoutId);
      clearTimeout(idleId);
      signal?.removeEventListener('abort', onAbort);
    };
    signal?.addEventListener('abort', onAbort, { once: true });
    touch();

    proc.stdout?.on('data', (data: Buffer) => {
      const text = data.toString();
      stdout += text;
      touch();
      if (!onStdoutLine) return;
      pending += text;
      const lines = pending.split('\n');
      pending = lines.pop() ?? '';
      for (const line of lines) onStdoutLine(line.replace(/\r$/, ''));
    });

    proc.stderr?.on('data', (data: Buffer) => {
      stderr += data.toString();
      touch();
    });

    proc.on('error', (error: Error) => {
      clearTimers();
      reject(startFailure(error, cwd));
    });

    proc.on('close', (code: number | null, signal: NodeJS.Signals | null) => {
      clearTimers();

      if (killed) return; // Already rejected: timed out, idle or cancelled
      if (onStdoutLine && pending) onStdoutLine(pending.replace(/\r$/, ''));

      // A process ended by a signal has no exit code: something outside stopped it (an out-of-memory killer, a `kill`,
      // a container stopping) and what it printed is cut short. It is a failure, never an exit code of 0.
      if (code === null) {
        reject(new CliExecutionError(
          `mloop was stopped by ${signal ?? 'a signal'} before it finished`,
          -1,
          stdout,
          stderr
        ));
        return;
      }

      const exitCode = code;
      const result: ExecuteResult = { stdout, stderr, exitCode };

      if (exitCode !== 0) {
        void olderCliHint(stderr).then(hint => reject(new CliExecutionError(
          `mloop exited with code ${exitCode}`,
          exitCode,
          stdout,
          stderr,
          hint
        )));
      } else {
        resolve(result);
      }
    });
  });
}

/** The parse error System.CommandLine gives for an option or a command the CLI does not have. */
const UNKNOWN_OPTION = /Unrecognized command or argument/;

const installedVersions = new Map<string, Promise<string | null>>();

/** The installed CLI's version (`mloop --version`), read once per CLI path; null when it cannot be read. */
function installedCliVersion(): Promise<string | null> {
  const path = getMloopPath();
  let version = installedVersions.get(path);
  if (version === undefined) {
    version = new Promise(resolve => {
      execFile(path, ['--version'], { timeout: 30_000, windowsHide: true }, (error, out) =>
        resolve(error ? null : /\d+\.\d+\.\d+/.exec(out)?.[0] ?? null));
    });
    installedVersions.set(path, version);
  }
  return version;
}

/**
 * When a command failed on an option it does not know and the installed CLI is older than the one this server's tools are
 * checked against, what to do — the parse error alone sent callers to rewrite their arguments.
 */
async function olderCliHint(stderr: string): Promise<string | undefined> {
  if (!UNKNOWN_OPTION.test(stderr)) return undefined;
  const installed = await installedCliVersion();
  if (installed === null || compareVersions(installed, checkedCliVersion) >= 0) return undefined;
  return `The installed mloop is ${installed}; this server's tools are checked against ${checkedCliVersion} and pass options an older CLI ` +
    `does not have. Update it: dotnet tool update -g mloop`;
}

/** Orders two `major.minor.patch` versions. */
export function compareVersions(a: string, b: string): number {
  const pa = a.split('.').map(Number);
  const pb = b.split('.').map(Number);
  for (let i = 0; i < 3; i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d !== 0) return Math.sign(d);
  }
  return 0;
}

/**
 * Why mloop did not start. Node gives the same `spawn mloop ENOENT` for a folder that is not there and for a missing mloop; the caller
 * has something different to do about each.
 */
export function startFailure(error: Error, cwd: string | undefined): CliExecutionError {
  if (cwd !== undefined && !statSync(cwd, { throwIfNoEntry: false })?.isDirectory()) {
    return new CliExecutionError(`There is no folder '${cwd}'.`, -1, '', '',
      'Give the path of an existing folder, best as an absolute path: a relative one starts where this server was started.');
  }
  if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
    return new CliExecutionError(`The mloop command was not found ('${getMloopPath()}').`, -1, '', '',
      'Install it (dotnet tool install -g mloop), or set MLOOP_PATH in this server\'s environment to the mloop executable.');
  }
  return new CliExecutionError(`mloop could not be started: ${error.message}`, -1, '', '');
}

/**
 * Starts mloop and leaves it running after this server returns — `mloop serve`. Its output goes to `logFile`; the
 * caller watches the returned process only for an early exit.
 */
export function startMloopDetached(args: string[], cwd: string | undefined, logFile: string): ChildProcess {
  const log = openSync(logFile, 'a');
  try {
    const proc = spawnMloop(args, cwd, undefined, ['ignore', log, log]);
    proc.unref();
    return proc;
  } finally {
    closeSync(log);
  }
}

/** Stops a process started by {@link startMloopDetached} — and what it started. */
export function stopMloop(proc: ChildProcess): void {
  killTree(proc.pid);
}

function spawnMloop(
  args: string[],
  cwd: string | undefined,
  env: Record<string, string> | undefined,
  stdio: Array<'pipe' | 'ignore' | number>,
): ChildProcess {
  // No shell: every argument reaches mloop exactly as given. Through a shell, a text, a file name or a label the
  // caller passed was parsed as shell syntax — a quote or a `$(…)` in it ran as a command. The CLI is an executable
  // on every platform (a dotnet tool installs `mloop.exe` on Windows), which spawn finds on PATH without one.
  return spawn(getMloopPath(), args, {
    cwd,
    env: { ...process.env, ...env },
    windowsHide: true,
    stdio,
    // Its own process group, so stopping it stops mloop and whatever it started.
    detached: process.platform !== 'win32',
  });
}

/** Stops a command started by {@link executeMloop} and whatever it started. */
function killTree(pid: number | undefined): void {
  if (pid === undefined) return;
  try {
    if (process.platform === 'win32') spawn('taskkill', ['/pid', String(pid), '/T', '/F'], { windowsHide: true });
    else process.kill(-pid, 'SIGTERM');
  } catch {
    // Already gone.
  }
}

/**
 * Build CLI arguments from a parameter object
 * Handles common patterns like --flag, --key=value
 */
export function buildArgs(
  command: string,
  params: Record<string, unknown>
): string[] {
  const args: string[] = [command];

  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === false) {
      continue;
    }

    // Convert camelCase to kebab-case for CLI flags
    const flag = `--${key.replace(/([A-Z])/g, '-$1').toLowerCase()}`;

    if (value === true) {
      args.push(flag);
    } else {
      args.push(flag, String(value));
    }
  }

  return args;
}

/**
 * Build CLI arguments for positional + named parameters
 */
export function buildArgsWithPositional(
  command: string,
  positional: string[],
  params: Record<string, unknown>
): string[] {
  const args: string[] = [command, ...positional];

  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === false) {
      continue;
    }

    const flag = `--${key.replace(/([A-Z])/g, '-$1').toLowerCase()}`;

    if (value === true) {
      args.push(flag);
    } else {
      args.push(flag, String(value));
    }
  }

  return args;
}
