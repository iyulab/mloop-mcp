# Changelog

All notable changes to `@iyulab/mloop-mcp` are recorded here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses [Semantic Versioning](https://semver.org/).
Releases before 0.11.3 are described by their commits. 0.12.0 includes the 0.11.3 fix.

## [Unreleased]

### Added

- **The prompt `expert_playbook`**: a working method for an agent whose user knows the data but not machine learning — what to ask, how to hold rows
  back, what to compare with, and when to say that no model should be used. Also the resource `mloop://playbook`. On 32 made-up tables it raised the
  right endings from 48 to 66 of 128 runs; 46 of 128 still recommended a model that should not be used, so a person has to confirm the answer.
- **What of your data each tool's answer carries** is written down (the resource `mloop://data-in-answers`, a table in the README) and checked against
  the real CLI (`npm run check:answers`): values of single rows, names and statistics, or nothing.
- `mloop_train` takes `splitGroup`, passed as `mloop train --split-group`: the column that names what a row belongs to (a lot, a patient, a machine), whose rows are trained on together or tested on together.
- `mloop_quick_start` and `mloop_auto_train` take `splitGroup` too, and the agent guide has three questions to ask before training: things never seen, days to come, and what an answer that learned nothing scores.
- `mloop_features_select` takes patterns and list files (`visits_*`, `@notes.txt`) and `allModels` (`--all-models`): one selection for every model without its own. The answer has it under `features`.
- `mloop_explain` takes `groups` (`--group`): columns shuffled together, such as `["visits=visits_*"]`.
- `mloop_prep_plan` takes `values` and `to` of the step `replace-values`, which makes codes that stand for "unknown" (`99` in a column of 1 to 4) missing.
- **The tools are checked against MLoop 0.60.0**, which these options and `splitGroup` need.

## [0.22.0] - 2026-12-17

### Added

- **`mloop_train` and `mloop_predict` take `inputContract`** (`--input-contract`, MLoop 0.57.1): your name for how the rows were prepared. A prediction that names another one than the model was trained under is refused; when only one side names it, the answer carries a warning and `inputContractUnchecked`.
- **`mloop_train` says that `encoder` also trains an image classifier** (MLoop 0.57.1) — a linear head on the encoder's vectors, without the TensorFlow runtime — and `mloop_export_onnx` what the export of such a model holds.
- **The tools are checked against MLoop 0.57.1.**

## [0.21.0] - 2026-12-14

### Breaking for readers

- **An argument a tool does not have is refused.** It was dropped in silence, so a misspelt `time` or `noPromote` ran another command than the one asked for. Send the names `tools/list` gives.
- **Every error of a tool is now JSON**: a failed `mloop_train` or `mloop_serve`, a call refused before a command runs (a missing, unknown or wrong argument too), and a command that was stopped, timed out, was cancelled or did not start. Read `error`, `hint` and `output` where the text was the message alone or `… Stderr: … Stdout: …`. `isError` is as before.
- **`error` of a failed `mloop_auto_train` or `mloop_quick_start` is the message**, with `hint` and `output` beside it; it was a JSON document written as text. Read it as it is, without parsing it again.
- **`mloop_serve` fails when a server already answers at that address.** It answered with that server's URL as if it had started one, with the process id of one that had already ended; the other server may serve another project. Use the running server, stop it, or give another `port`.
- **`mloop_project_overview` fails when `status` or `list` fails** (`isError`, with the reason). It answered `success: true` with the error inside `status` and `experiments`. Check `isError`.

### Added

- **`mloop_update_check`**: the installed and the latest `mloop`, how this copy was installed and the command that updates it (`mloop update --check --json`, MLoop 0.56.0). It installs nothing.
- **The tools are checked against MLoop 0.56.0.**

### Fixed

- **The note that the installed `mloop` is older than these tools need reaches the caller.** A command run with `--json` answers an unknown option as JSON, and that answer replaced the note, so every tool lost it; it is now the answer's `hint`.
- **A server that does not start says why in `error`**, with what to do in `hint` (a port in use or out of range, no host of that name). `mloop_serve` gave the exit code and left the reason in `output`.
- **A project folder that does not exist is named, and a missing `mloop` says how to install it.** Both were `Failed to execute mloop: spawn mloop ENOENT`; from `mloop_serve` either one ended the MCP server.
- **A command stopped by a signal sends the end of what it printed**, not every trial of the run so far, and never passes a document printed before the stop off as its answer.

## [0.20.0] - 2026-12-07

### Added

- **`mloop_train` takes `allowUnreadText`** (`mloop train --allow-unread-text`, MLoop 0.55.0), which trains a text task on text its pretrained model cannot read. MLoop 0.55.0 refuses such a run before it starts.
- **The tools are checked against MLoop 0.55.0.**
- **`mloop_predict` takes `saveImages`** — a folder to write a copy of each picture into with what was found drawn on it (object detection: the boxes with labels and scores; image anomaly: a heat map with the farthest part outlined), as `mloop predict --save-images` does. The tool did not pass the option.
- **A command that fails on an option the installed `mloop` does not know says the CLI is older than the one this server is checked against**, with the update command (`dotnet tool update -g mloop`). The parse error alone (`Unrecognized command or argument`) sent callers to rewrite their arguments. The version this release is checked against is in `package.json` (`mloop.cli`, 0.55.0).
- **CI checks the tools against that CLI**: it installs exactly `mloop.cli` and runs `check:cli` (every option a tool passes is one the CLI has) and `check:output` (every field the code reads is in what it prints, after one short training run). Both ran only by hand before.

### Fixed

- **`mloop_train` no longer stops a fit that uses no time budget** (text classification, sentence similarity, NER, question answering, object detection, image classification, forecasting, recommendation). Its wall-clock bound was computed from the `time` the call passed — `time` plus at least ten minutes — and those fits are not shortened by `time`: a 10-epoch text model given `time: 60` was stopped at eleven minutes and answered as timed out. The bound is now armed when the run announces the budget it searches within (the `main` phase with `timeLimitSec`, counted from then), and a run that announces none — every fit above, and a search before it starts — has only the idle bound (twenty minutes without output). A search sized from the data now has a bound too, from the budget it announced.
- **A `mloop` command stopped by a signal is a failure** (an out-of-memory killer, a `kill`, a container stopping). It ended with no exit code, which was read as 0: the tool answered success with whatever the command had printed before it was stopped — a cut JSON document from `list` or `predict`. The answer now says `mloop was stopped by SIGKILL before it finished`, with the output it did print.

## [0.19.0] - 2026-11-23

### Added

- `mloop_feedback` takes `experiment` for the `metrics` action, passed as `mloop feedback metrics --experiment`: an experiment id, or `all` for every experiment's answers. Without it the CLI reads the experiment in production (the answers `mloop_trigger` judges) — an `mloop` that has the option is needed to pass it.

## [0.18.0] - 2026-11-19

### Added

- `mloop_export_onnx` takes `annotations`, passed as one `mloop export onnx --annotation key=value` per pair: opaque text written into the manifest's `annotations` — for example the version of the preprocessing that feeds the graph — which a hash or signature over the manifest then covers. Needs an `mloop` that has `--annotation`.

## [0.17.0] - 2026-11-16

### Added

- `mloop_train` takes `userColumn` and `itemColumn`, passed as `mloop train --user-column` / `--item-column`: the columns of who rated and what was rated for a recommendation model, as `groupColumn` names the query column of a ranking one (they override `user_column` / `item_column` in `mloop.yaml`). `mloop_promote` and `mloop_rollback` take `by`, passed as `--by`: who is changing production, recorded in the promotion history. Needs an `mloop` that has the options.
- `mloop_feedback` `add` takes `file`, passed as `mloop feedback add --from-file`: a table (CSV, TSV, a workbook, …) with one row per prediction — its prediction id and the actual value — to record many at once instead of `predictionId` and `value` (the two are not mixed). `idColumn`, `actualColumn`, `sourceColumn` and `weightColumn` name the columns (default `prediction_id`, `actual`, `source`, `weight`), and `source` / `weight` fill the rows whose cells are empty. A row that cannot be recorded comes back by its row number and the others are recorded; the call then reports an error carrying that list. Needs an `mloop` that has `feedback add --from-file`.

### Changed

- `mloop_promote` documents the `notBetterThanProduction` field the result carries when the promoted model does not beat the production model it replaces (`mloop promote --json`, mloop >= 0.51): the promotion still happens, and an agent should read the reason and both scores before reporting it as an improvement. Description only — the tool passes the CLI's JSON through unchanged.

## [0.16.0] - 2026-11-09

### Added

- `mloop_train` takes `ensemble`, passed as `mloop train --ensemble`: answer with a weighted blend of the trainer search's best trials when it scores better out of fold (binary classification and regression). A blend is one model file several times larger and a single-row request to a served model takes several times as long; `mloop_export_onnx` refuses it. Needs an `mloop` that has the flag.

### Changed

- The descriptions of the data-file arguments (`mloop_train`, `mloop_auto_train`, `mloop_evaluate`, `mloop_explain`, `mloop_predict`, `mloop_prep`) and the agent guide say where the default comes from when `dataFile` is left out: the `data.train`, `data.test` or `data.predict` the project's `mloop.yaml` declares, else `datasets/train.csv`, `datasets/test.csv` or `datasets/predict.csv`. An agent reading them no longer assumes the conventional file when the project names another one. No behaviour change.

## [0.15.0] - 2026-11-02

### Added

- `mloop_predict` takes `scoreThreshold`, passed as `mloop predict --score-threshold`: for an object-detection model, the confidence a box needs to be reported (default 0.5). A detector that finds objects without being 0.5 confident scores `map_50` 0 and shows nothing at the default; `0.3` (then lower) shows what it finds. Needs an `mloop` that has the flag; any other task refuses it.
- `mloop_train` takes `epochs`, passed as `mloop train --epochs`: how many epochs a deep-learning task (text classification, sentence similarity, NER,
  question answering, object detection) trains for. `time` does not shorten such a fit, so the epoch count is its one dial on cost - try 2 first to see
  what an epoch costs on the machine. Needs an `mloop` that has the flag; a task that does not count epochs refuses it.
- Options the CLI had and the tools could not pass now are fields: `records` (the dotted path to the rows of a JSON data file) on `mloop_info`,
  `mloop_analyze`, `mloop_threshold`, `mloop_calibrate` and `mloop_detect`; `trials` on `mloop_list` (one experiment's trial leaderboard);
  `from` / `to` on `mloop_logs` and `mloop_feedback` (`list`, `metrics`) and `limit` on `mloop_feedback` `list`; `accuracy` and `feedback`
  thresholds on `mloop_trigger`; `best`, `metric` and `metricsFile` on `mloop_compare` (its `experiments` may now be left out, to compare the
  model's completed experiments); `model` (a model file) on `mloop_predict`.
- `mloop_train` takes `analyzeData` (check the data quality and train nothing), `generateScript` (write a preprocessing script from that check), `autoMerge`
  (merge the CSV files of one schema in `datasets/`) and `autoTime` (`true` sizes the time budget from the data even where `mloop.yaml` sets one, `false`
  keeps the 300 s default). The answer of a data check carries `analysis` (the findings, each with a suggested fix; an empty list when there are none) and,
  with `generateScript`, `script` (the path written) in place of `result`. The events come from an `mloop` newer than 0.48: older ones say nothing for
  `--analyze-data --json`, and both fields are then null.
- `decideOnly` on `mloop_promote` (report what `latest`/`best` would promote and move nothing), `modelName` and `label` on `mloop_init`, `verbose` on
  `mloop_status` and `mloop_validate`, `list` on `mloop_prep_plan`, and `textFile` on `mloop_embed` (a file of texts, one per line).
- `mloop_sample` takes `records` (the dotted path to the rows of a JSON data file) and says that `dataFile` may be a TSV, JSON, Excel or Parquet file - the sample is
  written as CSV. Needs an `mloop` that reads those formats in `sample create --from`.
- Three tools for commands the CLI had and the server did not: `mloop_explain` (which input columns a model relies on — permutation importance on a labeled
  file; needs an `mloop` newer than 0.48), `mloop_runtime` (list, install or remove the deep-learning runtimes `tf`, `torch`, `onnxruntime`) and
  `mloop_docker` (write the Dockerfile and docker-compose.yml that serve a model). `mloop_encoder` also takes `add`: register an encoder of your own from its
  definition file, ONNX graph and, for a text encoder, tokenizer.

### Fixed

- The package's `repository` field names this repository (`iyulab/mloop-mcp`). It pointed at the `MLoop` repository with a `mcp` directory, which that repository does
  not have, so the npm page linked to a repository that does not hold this code (and a provenance statement made from this repository's
  workflow would not have matched it).

## [0.14.0] - 2026-10-30

### Added

- `mloop_train` takes `maxTrials`, passed as `mloop train --max-trials`: the trainer search stops after that many trials within `time`, so the
  same call trains the same search on a fast machine and a slow one. Needs an `mloop` that has the flag; a task that runs no search refuses it.
- `mloop_init`, `mloop_train` and `mloop_quick_start` take every task the `mloop` CLI has — all sixteen, where they listed three
  (`regression` and the two classification tasks) and an agent could not start a forecasting, clustering, image or text project.
  The list is one module (`src/tasks.ts`); `npm run check:cli` now also compares it with `mloop init --help` and reports a task the
  tools lack or one the CLI does not know.
- `mloop_train` passes `groupColumn` (ranking), `encoder` and `bankSize` (image-anomaly), `maxRows`, `samplingStrategy`, `seed` and
  `records` (a JSON data file's row path) to the matching `mloop train` options.
  `encoder`, `bankSize` and the `image-anomaly` task need `mloop` 0.47 or later.
- `mloop_evaluate` takes `normalClass` (the subfolder of normal pictures for an image-anomaly model) and `records`; `mloop_predict` takes `records` and
  `includeFeatures` (false leaves the input columns out of the output file).

- `mloop_analyze` takes the `series` aspect with `column`, `maxLag` and `aroundTrend`: one column read as an ordered series, answered as the
  autocorrelation and partial autocorrelation functions with their bands, the ADF and KPSS stationarity tests read together, and the
  dominant period. It needs `mloop` 0.48 or later. A label and a model name are not used by this aspect and are not passed.
- Every tool now carries the four MCP safety hints (`readOnlyHint`, `destructiveHint`, `idempotentHint`, `openWorldHint`), so a client's
  approval policy can read what a tool may do instead of guessing from its name. Twelve tools only read (`mloop_list`, `mloop_status`,
  `mloop_info`, `mloop_analyze`, `mloop_compare`, `mloop_evaluate`, `mloop_validate`, `mloop_logs`, `mloop_trigger`, `mloop_drift`,
  `mloop_embed`, `mloop_project_overview`) and so does `mloop_token`; the rest write, and those that can overwrite a file at a path
  the caller names or delete a setting, a threshold or an installed encoder say `destructiveHint: true`. The hints live in one table
  (`src/tool-hints.ts`) and the server refuses to start with a tool that has none.
- The repository and the package carry a `LICENSE` file (MIT, as `package.json` already declared).
- `mloop_threshold` takes `guarantee`, a risk such as 0.05 used with `precision`: the threshold is then the lowest one whose
  precision is certified to reach the target (wrong in at most that share of the files it could be run on) instead of the lowest
  one that reached it on the file, and the command refuses, writing nothing, when the file has too few rows to carry the
  guarantee. It needs `mloop` 0.48 or later.

### Changed

- `mloop_quick_start`'s `label` is optional (omit it for a task that learns without one) and its `dataFile` may be a folder of pictures.

## [0.13.0] - 2026-10-27

`mloop_feedback`, `mloop_sample`, `mloop_init` and `mloop_quick_start` need `mloop` 0.47 or later; the other tools
work with `mloop` 0.40 or later as before.

### Changed

- **Breaking for a server run against an older `mloop`:** `mloop_feedback` (list, metrics) and `mloop_sample` name the
  model with `--name` — the CLI's spelling for a model name since 0.47, where `--model` now means a model file — and
  ask for `--json`.
- `mloop_init`, `mloop_feedback` (add) and `mloop_sample` (create) answer the command's JSON (`--json`, new in `mloop`
  0.47) instead of its console text, as every other tool does; `mloop_quick_start` initialises through the same JSON.

## [0.12.0] - 2026-10-26

Every tool works with `mloop` 0.40 or later; `mloop_train`, `mloop_auto_train` and `mloop_quick_start` report
whether the experiment was promoted with `mloop` 0.46.0 or later.

### Added

- `mloop_token` issues the bearer token a server started with `mloop_serve` requires on every endpoint but
  `/health`; `mloop_embed` turns images or texts into vectors with the encoder's identity; `mloop_encoder` lists,
  installs and removes the pretrained encoders.
- The server speaks both MCP protocol eras over stdio: a client opening with `initialize` (2025-11-25 and earlier)
  and a 2026-07-28 client opening with `server/discover` (MCP TypeScript SDK v2).
- `mloop_train`, `mloop_auto_train` and `mloop_quick_start` report progress: a call that carries a progress token
  gets a notification for each phase and, at most once a second, for the trial just finished, with the time so far
  and the budget.
- Cancelling a tool call stops the command it runs — the whole process group, so a cancelled training run does not
  keep going in the background.

### Changed

- `mloop_train` answers the run's own result as JSON — `result` (experiment id, trainer, metrics, the model and
  report paths), `promotion` (`promoted`, `keptInStagingReason`) and `warnings` — instead of its console text, and a
  failed run answers the run's error messages. `mloop_auto_train` and `mloop_quick_start` carry the same in their
  answers; `mloop_quick_start` no longer reads the experiment id and promotion out of the console text.
- `mloop_compare`, `mloop_info`, `mloop_logs`, `mloop_status`, `mloop_validate`, `mloop_project_overview` and
  `mloop_auto_train`'s experiment list answer the command's JSON (`--json`) instead of console tables. A command
  that fails with a structured answer — `mloop_validate` on an invalid `mloop.yaml` — returns that JSON as the error.
- No tool has a fixed wall-clock limit any more: commands whose duration follows the data (predict, evaluate,
  analyze, info) were stopped after 5 or 10 minutes. A command is now stopped when its call is cancelled or when it
  writes nothing for 20 minutes; a training run with `time` also when it runs well past its budget (the budget plus
  10 minutes, or half again for budgets over 20 minutes). `executeMloop` has no default `timeout`, and takes
  `idleTimeout`, `signal` and `onStdoutLine`.
- Built with TypeScript 7.

### Fixed

- `mloop_evaluate` given a test file without an experiment dropped the file — the CLI takes it only after an
  experiment id — and evaluated on `datasets/test.csv` or failed. It now evaluates production on that file.
- `mloop_train` and `mloop_auto_train` stopped a run after 10 and 20 minutes whatever its `time`, so a run asked
  for an hour was killed a sixth of the way in.
- `mloop_serve` answered that the server was running in the background after its 5-second timeout — which is what
  stopped it. It now starts the server detached, waits for `/health`, and returns the URL, process id, log file and
  the command that stops it; a server that exits first, or does not answer within a minute, is an error carrying its
  output.

### Removed

- The hand-written JSON Schema copies (`*InputSchema`) and the `allTools` list exported from `./tools`: the server
  registers the zod schemas, and `tools/list` is unchanged. Import the `*Schema` zod objects instead.

## [0.11.3] - 2026-10-25

### Security

- Tool arguments reached the CLI through a shell, with only values containing a space quoted: a quote, `$(…)`, a
  backtick or a semicolon in any value a caller passed — a file name, a label, a text — ran as a shell command with
  the server's privileges. The CLI is now started without a shell, with its arguments passed as given. Every release
  before 0.11.3 is affected; 0.11.3 is 0.11.2 with this fix (and the lockfile's patched body-parser).
