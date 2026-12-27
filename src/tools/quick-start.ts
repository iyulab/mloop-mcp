/**
 * mloop_quick_start tool - One-step project setup: init -> train -> auto-promote
 */

import { z } from 'zod';
import { mkdirSync } from 'fs';
import type { ServerContext } from '@modelcontextprotocol/server';
import { executeMloop, buildArgsWithPositional } from '../executor.js';
import { runTraining } from '../training-run.js';
import { read } from '../cli-fields.js';
import { stepError } from '../utils/errors.js';
import { taskSchema } from '../tasks.js';

export const quickStartSchema = z.object({
  projectPath: z.string().describe('Project directory path'),
  dataFile: z.string().describe('Training data: a CSV (or other table) file, or for the image tasks a folder of pictures'),
  label: z.string().optional().describe('Label column name (omit for tasks that learn without one: clustering, anomaly-detection, image-anomaly, ...)'),
  task: taskSchema
    .describe('ML task type'),
  time: z.number().positive().optional()
    .describe('Training time in seconds (omit for auto-time)'),
  splitGroup: z.string().optional()
    .describe('Column that names what a row belongs to when several rows share one outcome (a lot, a patient, a machine), as for mloop_train: its rows are trained on together or tested on together. Name it whenever the model will answer for new ones; without it the score is that of ones the model has seen'),
});

export type QuickStartParams = z.infer<typeof quickStartSchema>;

export async function quickStart(params: QuickStartParams, ctx?: ServerContext): Promise<{ content: Array<{ type: 'text'; text: string }>; isError?: boolean }> {
  const steps: string[] = [];
  try {
    // Step 1: Init (ensure directory exists)
    mkdirSync(params.projectPath, { recursive: true });
    const initArgs = buildArgsWithPositional('init', ['.'], { task: params.task, json: true });
    await executeMloop(initArgs, { cwd: params.projectPath });
    steps.push('Project initialized');

    // Step 2: Train (auto-time if time not specified)
    const trainParams: Record<string, unknown> = {};
    if (params.label) trainParams['label'] = params.label;
    if (params.time) trainParams['time'] = params.time;
    if (params.splitGroup) trainParams['split-group'] = params.splitGroup;
    const trainArgs = buildArgsWithPositional('train', [params.dataFile], trainParams);
    const training = await runTraining(trainArgs, params.projectPath, params.time, ctx);
    steps.push('Model trained');

    const expId = String(read(training.result, 'train#result', 'experimentId') ?? 'unknown');
    if (read(training.promotion, 'train#promotion', 'promoted') === true) {
      steps.push(`${expId} auto-promoted to production`);
    }

    return {
      content: [{
        type: 'text',
        text: JSON.stringify({
          success: true,
          summary: `Project initialized and model trained (${expId})`,
          steps,
          training: training,
        }, null, 2),
      }],
    };
  } catch (error) {
    return {
      content: [{
        type: 'text',
        text: JSON.stringify({
          success: false,
          summary: 'Quick start failed',
          steps_completed: steps,
          ...stepError(error),
        }, null, 2),
      }],
      isError: true,
    };
  }
}

export const quickStartTool = {
  name: 'mloop_quick_start',
  description: 'One-step project setup: initialize -> train -> auto-promote. Provide data file, label, and task type to go from zero to production model.',
  handler: quickStart,
};
