/**
 * What of the user's data a tool's answer carries. An answer is read by a model, which may run elsewhere, so this is what
 * leaves the machine when an agent calls the tool. The file itself is read where the CLI runs.
 *
 * Written for the most a tool can show in any of its modes. `scripts/check-data-in-answers.mjs` calls the tools on a table of
 * marked names and values with the real CLI and fails when an answer carries more than is written here.
 *
 *  - nothing - no name and no value from the data.
 *  - summary - column names, class and category names, counts, statistics and extremes (a smallest or largest value is a value).
 *  - rows    - values of single rows, or something computed from one row's text or picture.
 */

export type Carries = 'nothing' | 'summary' | 'rows';

export const DATA_IN_ANSWERS: Readonly<Record<string, Carries>> = {
  mloop_logs: 'rows',      // every logged input with its answer
  mloop_predict: 'rows',   // with `output` the first rows of the written file, inputs included; otherwise the answers only
  mloop_detect: 'rows',    // every point of the series
  mloop_feedback: 'rows',  // the recorded actual values
  mloop_embed: 'rows',     // a vector of each text or picture

  mloop_info: 'summary',
  mloop_analyze: 'summary',
  mloop_train: 'summary',
  mloop_auto_train: 'summary',
  mloop_quick_start: 'summary',
  mloop_list: 'summary',
  mloop_project_overview: 'summary',
  mloop_compare: 'summary',
  mloop_evaluate: 'summary',
  mloop_explain: 'summary',
  mloop_threshold: 'summary',
  mloop_calibrate: 'summary',
  mloop_drift: 'summary',
  mloop_validate: 'summary',
  mloop_prep: 'summary',
  mloop_prep_plan: 'summary',
  mloop_features_select: 'summary',
  mloop_sample: 'summary',
  mloop_export_onnx: 'summary',

  mloop_init: 'nothing',
  mloop_status: 'nothing',
  mloop_promote: 'nothing',
  mloop_rollback: 'nothing',
  mloop_trigger: 'nothing',
  mloop_serve: 'nothing',
  mloop_token: 'nothing',
  mloop_encoder: 'nothing',
  mloop_runtime: 'nothing',
  mloop_docker: 'nothing',
  mloop_update_check: 'nothing',
};

const named = (carries: Carries): string =>
  Object.entries(DATA_IN_ANSWERS).filter(([, c]) => c === carries).map(([name]) => `\`${name}\``).join(', ');

/** The table in words, for a person or an agent. */
export function dataInAnswers(): string {
  return [
    `- Values of single rows: ${named('rows')}. \`mloop_predict\` shows input values only with \`output\` (the first rows of the file it wrote).`,
    `- Column names, class and category names, counts and statistics, smallest and largest values: ${named('summary')}.`,
    `- Nothing from the data: ${named('nothing')}.`,
    '- An error may quote the name or the value it stopped at, whichever the tool.',
  ].join('\n');
}
