/**
 * mloop_serve tool - Start REST API server
 */

import { z } from 'zod';
import { readFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { startFailure, startMloopDetached, stopMloop } from '../executor.js';
import { CliExecutionError, formatError, stripAnsi } from '../utils/errors.js';

export const serveSchema = z.object({
  projectPath: z.string().describe('Path to MLoop project directory'),
  port: z.number().optional().describe('Port number (default: 5000)'),
  host: z.string().optional().describe('Host to bind to'),
});

export type ServeParams = z.infer<typeof serveSchema>;

/** How long the server may take to answer `/health` — it loads and preloads models before it listens. */
const STARTUP_MS = 60_000;

export async function serve(params: ServeParams): Promise<{ content: Array<{ type: 'text'; text: string }>; isError?: boolean }> {
  const { projectPath, host } = params;
  const port = params.port ?? 5000;

  const args: string[] = ['serve', '--port', String(port)];
  if (host) args.push('--host', host);

  const url = `http://${host && host !== '0.0.0.0' && host !== '*' && host !== '+' ? host : '127.0.0.1'}:${port}`;

  // A server already there would answer /health for the one started below, which cannot take the port and exits.
  if (await healthy(url)) {
    return failure(new CliExecutionError(`A server already answers at ${url}; no other was started.`, -1, '', '',
      'Use it if it serves this project, stop it, or give another port.'));
  }

  // The server outlives this call: it runs detached, its output in a log file the answer names.
  const logFile = join(tmpdir(), `mloop-serve-${port}-${Date.now()}.log`);
  const proc = startMloopDetached(args, projectPath, logFile);
  let exited: number | null | undefined;
  let notStarted: Error | undefined;
  proc.on('exit', (code) => { exited = code; });
  proc.on('error', (error) => { notStarted = error; });

  const deadline = Date.now() + STARTUP_MS;
  while (Date.now() < deadline) {
    if (notStarted) return failure(startFailure(notStarted, projectPath));
    if (exited !== undefined) {
      const output = logged(logFile);
      const { cause, tip } = reasonIn(output);
      return failure(new CliExecutionError(
        `mloop serve exited (code ${exited}) before answering ${url}/health${cause ? `: ${cause}` : '.'}`, -1, tail(output), '', tip));
    }
    if (await healthy(url)) {
      return {
        content: [{
          type: 'text',
          text: JSON.stringify({
            url,
            pid: proc.pid,
            log: logFile,
            stop: process.platform === 'win32' ? `taskkill /pid ${proc.pid} /T /F` : `kill -- -${proc.pid}`,
          }, null, 2),
        }],
      };
    }
    await new Promise(resolve => setTimeout(resolve, 500));
  }

  stopMloop(proc);
  return failure(new CliExecutionError(`mloop serve did not answer ${url}/health within ${STARTUP_MS / 1000} s and was stopped.`, -1, tail(logged(logFile)), ''));
}

async function healthy(url: string): Promise<boolean> {
  try {
    return (await fetch(`${url}/health`, { signal: AbortSignal.timeout(2_000) })).ok;
  } catch {
    return false; // Not listening.
  }
}

function failure(error: CliExecutionError): { content: Array<{ type: 'text'; text: string }>; isError: true } {
  return { content: [{ type: 'text', text: formatError(error) }], isError: true };
}

/** Why the command ended, as it wrote it: an `Error:` line and its `Tip:`, or the line above the usage text for an option it refused. */
function reasonIn(output: string): { cause?: string; tip?: string } {
  const lines = output.split(/\r?\n/).map(line => line.trim());
  const after = (label: string) => lines.find(line => line.startsWith(label))?.slice(label.length).trim();
  return { cause: after('Error:') ?? (lines.includes('Description:') ? lines[0] : undefined), tip: after('Tip:') };
}

function logged(logFile: string): string {
  try {
    return stripAnsi(readFileSync(logFile, 'utf8')).trim();
  } catch {
    return '';
  }
}

const tail = (output: string): string => output.split('\n').slice(-20).join('\n');

export const serveTool = {
  name: 'mloop_serve',
  description: 'Start the MLoop REST API server for serving predictions via HTTP. Returns once the server answers /health, with its URL, process id, log file and the command that stops it; the server keeps running after the call.',
  handler: serve,
};
