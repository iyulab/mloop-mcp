# mloop-mcp

MCP (Model Context Protocol) server for [MLoop](https://github.com/iyulab/MLoop) CLI.

Enables AI clients (Claude, Cursor, ironhive-cli) to perform MLOps tasks using MLoop's AutoML capabilities.

## Installation

```bash
npm install -g @iyulab/mloop-mcp
```

Or run directly with npx:

```bash
npx @iyulab/mloop-mcp
```

The server speaks MCP over stdio in both protocol eras: a client opening with `initialize` (2025-11-25 and
earlier) and a 2026-07-28 client opening with `server/discover`.

## Prerequisites

- Node.js 22+
- MLoop CLI 0.40 or later, installed and available in PATH (0.46.0 or later for the training tools to report
  whether the experiment was promoted)
  ```bash
  dotnet tool install -g mloop
  ```

### Custom MLoop Path

If MLoop is not in PATH, set the `MLOOP_PATH` environment variable:

```bash
# Windows
set MLOOP_PATH=%USERPROFILE%\tools\mloop.exe

# Linux/macOS
export MLOOP_PATH=/usr/local/bin/mloop
```

## Configuration

### For Claude Desktop

Add to your `claude_desktop_config.json`:

```json
{
  "mcpServers": {
    "mloop": {
      "command": "npx",
      "args": ["@iyulab/mloop-mcp"]
    }
  }
}
```

### For ironhive-cli

Add to `.ironhive/plugins.yaml`:

```yaml
plugins:
  mloop:
    transport: stdio
    command: npx
    args:
      - "@iyulab/mloop-mcp"
```

## Available Tools

| Tool | Description |
|------|-------------|
| `mloop_train` | Train ML models using AutoML |
| `mloop_predict` | Run predictions with trained models |
| `mloop_list` | List experiments and their metrics (structured JSON) |
| `mloop_promote` | Promote an experiment to production (explicit ID, `latest`, or `best`); a model the quality gate refuses needs `force`; `history` lists every change of production with the gate outcome (mloop >= 0.39) |
| `mloop_rollback` | Return production to the experiment it held before (or `to` a former production experiment) |
| `mloop_threshold` | Choose a binary model's decision threshold for a target precision on labeled rows, show it, or clear it (mloop >= 0.39) |
| `mloop_calibrate` | Fit a classifier's probability calibration (binary platt · isotonic, multiclass temperature) on labeled rows without retraining, show it, or clear it (mloop >= 0.40) |
| `mloop_export_onnx` | Model as ONNX + manifest (inputs and their data columns, outputs, classes, hashes) for runtimes without ML.NET |
| `mloop_info` | Analyze and profile datasets |
| `mloop_analyze` | Run one read-only EDA aspect (profile/correlation/importance/outliers/distribution/series) as structured JSON |
| `mloop_drift` | Recent inputs and answers vs the training data — PSI per column, for the answers (mloop >= 0.39), for free-text columns by length and unseen words (mloop >= 0.40), per slice, as JSON (mloop >= 0.38) |
| `mloop_detect` | One-shot time-series anomaly detection with SPC bounds — no training, no project required (mloop >= 0.21) |
| `mloop_prep_plan` | Declare a preprocessing step in mloop.yaml (policy only, no data change) as structured JSON |
| `mloop_features_select` | Declare feature include/exclude in mloop.yaml (policy only, no data change) as structured JSON |
| `mloop_status` | Show project status |
| `mloop_compare` | Compare multiple experiments |
| `mloop_evaluate` | Evaluate model performance as JSON; with `against`, compare two models row by row on the same rows (mloop >= 0.39) |
| `mloop_serve` | Start the REST API server; returns once it answers `/health`, and leaves it running |
| `mloop_token` | Issue the bearer token the server requires on every endpoint but `/health` (`role: admin` for writes) |
| `mloop_embed` | Images or texts to vectors with a pretrained encoder, with the encoder's identity (texts: mloop >= 0.46) |
| `mloop_encoder` | List, install (catalog: `dinov2-small`, `multilingual-minilm`), add your own (definition, ONNX graph, tokenizer) or remove pretrained encoders |
| `mloop_explain` | Which input columns a model relies on — permutation importance on a labeled file, in the metric `mloop_evaluate` reports (an `mloop` newer than 0.48) |
| `mloop_runtime` | List, install or remove the on-demand deep-learning runtimes (`tf`, `torch`, `onnxruntime`) |
| `mloop_docker` | Generate the Dockerfile and docker-compose.yml that serve a project's model |
| `mloop_init` | Initialize a new MLoop project (`mloop.yaml`, `datasets/`, `models/`) |
| `mloop_quick_start` | One step from zero to a production model: initialize, train, auto-promote |
| `mloop_auto_train` | Profile the data, train with an automatic time budget and list the experiments in one call |
| `mloop_project_overview` | Status, every experiment and the production model's metrics in one call |
| `mloop_validate` | Validate `mloop.yaml` (syntax, missing fields, invalid values) |
| `mloop_prep` | Run a model's declared preprocessing steps over a CSV file and write the prepared file |
| `mloop_logs` | View a model's prediction logs |
| `mloop_feedback` | Add the actual value for a logged prediction (source, optional weight) — or for many at once from a table (`file`) — list feedback, or read its metrics |
| `mloop_sample` | Create a sampled dataset from a CSV file, or a retraining dataset from logged predictions and feedback |
| `mloop_update_check` | Whether a newer `mloop` is published: installed and latest version, how this copy was installed and the command that updates it; installs nothing (mloop >= 0.56) |
| `mloop_trigger` | Check whether retraining is due, as JSON: one result per condition |

Every tool declares the MCP safety hints (`readOnlyHint`, `destructiveHint`, `idempotentHint`, `openWorldHint`) in `tools/list`, so a
client can apply an approval policy without reading tool names: the reading tools (`mloop_list`, `mloop_status`, `mloop_info`,
`mloop_analyze`, `mloop_compare`, `mloop_evaluate`, `mloop_validate`, `mloop_logs`, `mloop_trigger`, `mloop_drift`, `mloop_embed`,
`mloop_project_overview`, `mloop_token`, `mloop_explain`, `mloop_update_check`) change nothing; the others write, and `destructiveHint: true` marks the ones that can overwrite a
file at a path you name or delete a setting, a threshold, an installed encoder or runtime. The table is `src/tool-hints.ts`.

Two `mloop` options are left out on purpose, because each deletes data an agent cannot get back: `mloop logs prune` (drops the
prediction-log and feedback day-files older than the project's `retention.days`, which `mloop serve` already does once a day) and
`mloop promote --no-backup` (skips the backup `mloop_rollback` restores from). Run them from a shell, or set `retention:` in
`mloop.yaml`.

## Working for someone who does not know machine learning

The prompt `expert_playbook` (argument `request`, optional) gives an agent a working method: settle the decision and what a mistake costs before
opening the file, ask which columns are known at the time of the prediction, hold rows back the way future rows will be new, compare with how it is
decided today, and say "do not use a model" when that is the answer. Pick it in a client that lists prompts; the text is also the resource
`mloop://playbook`.

What to expect of it: on 32 made-up tables with known traps, two open-weight models of about 30B parameters reached the right ending in 66 of 128 runs
with it and in 48 of 128 without. In 46 of the 128 they still recommended a model that should not be used (55 without). It did not help where the
process had changed during the records, or where a good rule was already in use. **A person has to confirm the answer.**

### What an agent sees of your data

A tool's answer is read by the model behind your client, which may run on somebody else's machine.

| In the answer | Tools |
|---|---|
| Values of single rows | `mloop_logs`, `mloop_predict` (input values only with `output`: the first rows of the file it wrote), `mloop_detect`, `mloop_feedback`, `mloop_embed` (a vector of each text or picture) |
| Column names, class and category names, counts, statistics, smallest and largest values | `mloop_info`, `mloop_analyze`, the training, evaluation and preparation tools, `mloop_list`, `mloop_compare`, `mloop_drift` and the like |
| Nothing from the data | `mloop_init`, `mloop_status`, `mloop_promote`, `mloop_rollback`, `mloop_trigger`, `mloop_serve`, `mloop_token`, `mloop_encoder`, `mloop_runtime`, `mloop_docker`, `mloop_update_check` |

An error may quote the name or the value it stopped at. The whole list is the resource `mloop://data-in-answers` (`src/data-in-answers.ts`), and
`npm run check:answers` calls the tools on a table of marked values to check it.

## Tool Examples

### Train a model

```json
{
  "tool": "mloop_train",
  "arguments": {
    "projectPath": "/path/to/project",
    "dataFile": "datasets/train.csv",
    "label": "target",
    "task": "binary-classification",
    "time": 60
  }
}
```

The answer is the run's own result as JSON — `result` (experiment id, trainer, metrics, where the model and its
report are) and the `warnings` the run raised. A call that carries a progress token gets a progress notification for
each phase and, at most once a second, for the trial just finished (`trial 12: FastForest r_squared 0.8828 · 4.1 s of a
60 s budget`). Cancelling the call stops the training process. A run with `time` is stopped well past its budget
(the budget plus 10 minutes, or half again for budgets over 20 minutes); one without `time` sizes its own budget, so
it is stopped only when it writes nothing for 20 minutes. `mloop_auto_train` and `mloop_quick_start` train the same
way, and the answer carries `promotion` — whether the experiment went to production, and why not (`mloop` 0.46.0
and later).

Every other tool runs its command with no wall-clock limit (how long it takes follows the data) and stops it when
the call is cancelled or the command writes nothing for 20 minutes. `mloop_serve` returns once the server answers
`/health` and leaves it running, naming its URL, process id, log file and the command that stops it.

Tools answer the CLI's own JSON (`--json`) wherever the command has it — `mloop_list`, `mloop_compare`,
`mloop_info`, `mloop_status`, `mloop_validate`, `mloop_logs` and the rest — so an agent reads fields rather than
console tables. A command that fails with a structured answer (an invalid `mloop.yaml`, say) returns that JSON
as the error; any other failure is `{"error": …}` with `hint` (what to do, when the server knows) and `output` (the end of what
the command printed). An argument a tool does not have is refused by name, never ignored.

When the installed `mloop` is older than the one this server's tools are checked against (`mloop.cli` in `package.json`) and does
not know an option, `hint` names both versions and the update command; the calls it can serve go on working.

What a program can rely on between versions — fields keep their name, type and meaning, and one that has to change is listed
under *Breaking for readers* in the release notes — is stated for the CLI in
[Using MLoop from AI agents](https://github.com/iyulab/MLoop/blob/main/docs/AI-AGENTS.md#what-a-program-can-rely-on) and holds for
these tools, their names and their arguments too; their own list is in this package's `CHANGELOG.md`.

### Run predictions

```json
{
  "tool": "mloop_predict",
  "arguments": {
    "projectPath": "/path/to/project",
    "dataFile": "datasets/test.csv",
    "output": "predictions/output.csv"
  }
}
```

### List experiments

```json
{
  "tool": "mloop_list",
  "arguments": {
    "projectPath": "/path/to/project",
    "showAll": true
  }
}
```

### Promote to production

```json
{
  "tool": "mloop_promote",
  "arguments": {
    "projectPath": "/path/to/project",
    "experimentId": "exp-003",
    "force": true
  }
}
```

### Analyze dataset

```json
{
  "tool": "mloop_info",
  "arguments": {
    "dataFile": "datasets/train.csv",
    "projectPath": "/path/to/project"
  }
}
```

## Development

```bash
# Install dependencies
npm install

# Build
npm run build

# Run locally
npm start

# Test with MCP Inspector
npx @modelcontextprotocol/inspector node build/index.js

# Run the tests (builds first; starts the server over stdio)
npm test

# Check that every tool passes the CLI only options it has (needs the mloop CLI; pass its path if not on PATH)
npm run check:cli -- /path/to/mloop

# Check that the JSON fields the server reads by name are in what the CLI prints
npm run check:output -- /path/to/mloop
```

`check:cli` calls each tool with its schema filled in against a stand-in that records the command line, then compares
every option and argument with the real CLI's `--help`. Run it before a release and whenever a tool or the CLI's
options change — a tool passing an option the CLI does not have fails only when an agent calls it.

`check:output` is its other half: most tools hand the CLI's JSON on as it is, but a few places read a field by name (the
events of `mloop train --json`, the production map of `mloop list --json`). Those fields are declared in
`src/cli-fields.ts` — a read of an undeclared field does not compile — and `check:output` runs the real CLI (a short
training run in a temporary project) and reports every declared field it did not print. A CLI that renames a field
otherwise fails quietly: the field reads as missing.

## Architecture

```
ironhive-cli ──[MCP/STDIO]──> mloop-mcp ──[subprocess]──> mloop CLI ──> ML.NET
```

- **Pure Bridge Pattern**: 1:1 CLI mapping, no business logic, stateless
- **STDIO Transport**: Simple process communication
- **Subprocess Execution**: Each tool call spawns `mloop` CLI

## License

MIT
