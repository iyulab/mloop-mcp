/**
 * MCP Server for MLoop CLI
 */

import { McpServer, type ServerContext } from '@modelcontextprotocol/server';
import type { z } from 'zod';
import {
  trainTool, trainSchema,
  predictTool, predictSchema,
  listTool, listSchema,
  promoteTool, promoteSchema,
  rollbackTool, rollbackSchema,
  thresholdTool, thresholdSchema,
  calibrateTool, calibrateSchema,
  exportOnnxTool, exportOnnxSchema,
  infoTool, infoSchema,
  statusTool, statusSchema,
  compareTool, compareSchema,
  evaluateTool, evaluateSchema,
  serveTool, serveSchema,
  initTool, initSchema,
  validateTool, validateSchema,
  prepTool, prepSchema,
  logsTool, logsSchema,
  feedbackTool, feedbackSchema,
  sampleTool, sampleSchema,
  triggerTool, triggerSchema,
  driftTool, driftSchema,
  analyzeTool, analyzeSchema,
  detectTool, detectSchema,
  prepPlanTool, prepPlanSchema,
  featuresSelectTool, featuresSelectSchema,
  tokenTool, tokenSchema,
  embedTool, embedSchema,
  encoderTool, encoderSchema,
  explainTool, explainSchema,
  runtimeTool, runtimeSchema,
  dockerTool, dockerSchema,
  quickStartTool, quickStartSchema,
  autoTrainTool, autoTrainSchema,
  projectOverviewTool, projectOverviewSchema,
  updateCheckTool, updateCheckSchema,
} from './tools/index.js';
import { packageVersion } from './package-info.js';
import { checkArguments, published } from './arguments.js';
import { withRequestSignal } from './executor.js';
import { hintsFor } from './tool-hints.js';

type ToolResult = { content: Array<{ type: 'text'; text: string }>; isError?: boolean };

/** A tool module's definition: what the server registers under its name, and the function that answers it. */
interface ToolDefinition {
  name: string;
  description: string;
  // Each handler takes its own schema's parameters; the server validates against that schema before calling it.
  // The request's context carries its cancellation and progress token, for the tools that run long.
  handler: (params: any, ctx: ServerContext) => Promise<ToolResult>;
}

/** Every tool, with the schema its arguments are validated against — in the order `tools/list` names them. */
const tools: ReadonlyArray<readonly [ToolDefinition, z.ZodObject]> = [
  [trainTool, trainSchema],
  [predictTool, predictSchema],
  [listTool, listSchema],
  [promoteTool, promoteSchema],
  [rollbackTool, rollbackSchema],
  [thresholdTool, thresholdSchema],
  [calibrateTool, calibrateSchema],
  [exportOnnxTool, exportOnnxSchema],
  [infoTool, infoSchema],
  [statusTool, statusSchema],
  [compareTool, compareSchema],
  [evaluateTool, evaluateSchema],
  [serveTool, serveSchema],
  [initTool, initSchema],
  [validateTool, validateSchema],
  [prepTool, prepSchema],
  [logsTool, logsSchema],
  [feedbackTool, feedbackSchema],
  [sampleTool, sampleSchema],
  [triggerTool, triggerSchema],
  [driftTool, driftSchema],
  [analyzeTool, analyzeSchema],
  [detectTool, detectSchema],
  [prepPlanTool, prepPlanSchema],
  [featuresSelectTool, featuresSelectSchema],
  [tokenTool, tokenSchema],
  [embedTool, embedSchema],
  [encoderTool, encoderSchema],
  [explainTool, explainSchema],
  [runtimeTool, runtimeSchema],
  [dockerTool, dockerSchema],
  [quickStartTool, quickStartSchema],
  [autoTrainTool, autoTrainSchema],
  [projectOverviewTool, projectOverviewSchema],
  [updateCheckTool, updateCheckSchema],
];

/**
 * Create and configure the MCP server
 */
export function createServer(): McpServer {
  const server = new McpServer({
    name: 'mloop-mcp',
    version: packageVersion,
  });

  for (const [tool, schema] of tools) {
    const strict = schema.strict();
    server.registerTool(
      tool.name,
      // Strict: an argument the tool does not have is refused by name. Dropped in silence, a misspelt `time` or `noPromote` ran another
      // command than the one the caller asked for.
      { description: tool.description, inputSchema: published(strict), annotations: hintsFor(tool.name) },
      async (params, ctx) => {
        const checked = checkArguments(tool.name, strict, params);
        if ('refused' in checked) return { content: [{ type: 'text' as const, text: checked.refused }], isError: true };
        return withRequestSignal(ctx.mcpReq.signal, () => tool.handler(checked.args, ctx));
      }
    );
  }

  return server;
}
