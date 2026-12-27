# MLoop MCP — Agent Guide

## Quick Reference

| Tool | Purpose | Key Params |
|------|---------|------------|
| `mloop_quick_start` | Zero to production in one call (any task; `label` only for the tasks that have one) | `projectPath, dataFile, label?, task, splitGroup?` |
| `mloop_auto_train` | Retrain with auto-time | `projectPath, dataFile?, splitGroup?` |
| `mloop_project_overview` | Full project status | `projectPath` |
| `mloop_init` | Initialize project — any of the 16 tasks (`regression`, `binary-classification`, `multiclass-classification`, `anomaly-detection`, `clustering`, `ranking`, `forecasting`, `time-series-anomaly`, `image-classification`, `object-detection`, `image-anomaly`, `text-classification`, `sentence-similarity`, `ner`, `question-answering`, `recommendation`) | `projectPath, task` |
| `mloop_info` | Profile dataset | `dataFile, projectPath?` |
| `mloop_analyze` | One read-only EDA aspect as JSON | `aspect, dataFile, label?` |
| `mloop_detect` | One-shot TS-anomaly detection + SPC bounds (no training) | `dataPath, column?, threshold?, sensitivity?` |
| `mloop_prep_plan` | Declare a prep step in mloop.yaml (policy only) as JSON | `projectPath, set?/remove?, columns?, values?, to?` |
| `mloop_features_select` | Declare feature include/exclude in mloop.yaml (policy only) as JSON | `projectPath, drop?/keep?/reset?, allModels?` |
| `mloop_train` | Train model; `additionalDataFiles` merges more files (a retraining set from `mloop_sample`), `weight` trains on its weight column; answers the run's `result` and `warnings` as JSON, reports per-trial progress to a progress token, and stops the run when the call is cancelled | `projectPath, dataFile?, label?, time?, splitGroup?` |
| `mloop_predict` | Run predictions (production, or a candidate by `experimentId`) | `projectPath, dataFile?, experimentId?` |
| `mloop_list` | List experiments | `projectPath` |
| `mloop_promote` | Promote to production (ID or auto: latest/best); refused by the quality gate unless `force` | `projectPath, experimentId? \| latest? \| best?, force?` |
| `mloop_rollback` | Production back to the experiment it held before | `projectPath, to?` |
| `mloop_threshold` | Decision threshold for a target precision (binary) | `projectPath, precision?, precisionOf?, guarantee?, dataFile?, clear?` |
| `mloop_calibrate` | Probability calibration on labeled rows, no retraining (binary · multiclass) | `projectPath, dataFile?, method?, weight?, clear?` |
| `mloop_export_onnx` | Model as ONNX + manifest for runtimes without ML.NET | `projectPath, experimentId?, dataFile?, outputDir?` |
| `mloop_compare` | Compare experiments | `projectPath, experiments[]` |
| `mloop_status` | Project status | `projectPath` |
| `mloop_evaluate` | Evaluate model; `against` compares a candidate with production row by row | `projectPath` |
| `mloop_validate` | Validate config | `projectPath` |
| `mloop_prep` | Run preprocessing | `projectPath` |
| `mloop_logs` | View prediction logs | `projectPath` |
| `mloop_feedback` | Record the actual value of a logged prediction (`source`, `weight` = 1/p for a row reviewed with probability p) or of many at once from a table (`file`: one row per prediction), list it, or measure accuracy with it | `projectPath, action` |
| `mloop_sample` | A retraining dataset from a model's logged predictions and feedback (feedback under the model's label, weighted when feedback is), or a sample of a CSV | `projectPath, action` |
| `mloop_trigger` | Check retrain triggers | `projectPath` |
| `mloop_drift` | Input drift per column (PSI), answer drift, and per slice | `projectPath` |
| `mloop_serve` | Start API server; returns once `/health` answers, with its URL, pid, log file and stop command — it keeps running after the call | `projectPath` |
| `mloop_token` | Bearer token for the server (every endpoint but `/health`); `role: admin` for the write endpoints | `projectPath` |
| `mloop_embed` | Images or texts → vectors + encoder identity | `projectPath, images? \| texts?` |
| `mloop_update_check` | Is a newer mloop published, and what updates this one (installs nothing) | — |
| `mloop_encoder` | List · install · remove pretrained encoders | `projectPath, action` |

## Recommended Workflows

### The person knows the data but not machine learning
Start from the prompt `expert_playbook` (or the resource `mloop://playbook`), not from the one-call workflow below: a score from one call says nothing
about columns that are only known afterwards, rows that belong together, or a rule that is already as good.

### Before training: is the score one for where the model will be used?
Rows are held back at random unless you say otherwise. Ask first:
1. **Will it answer for things it has never seen** - new lots, patients, machines, shops - and does the file have several rows of each? Pass their
   column as `splitGroup`. Split row by row, the model is tested on things it has seen rows of, and the score does not hold on the next one.
2. **What does an answer that learned nothing score** - always the commonest class, always the average? A score close to that is no model. The
   quality gate refuses one at or below such a floor; it does not say that being a little above it is useful.
3. **Will it answer about days to come?** A random split tests it on days between the ones it trained on, which is easier. No tool here splits by
   time: train on a file that ends at some date, then `mloop_evaluate` on the rows after it, and report that score.

When none of these is in question, the one call below is right.

### New Project (1 call)
Use `mloop_quick_start` — handles init, train, and promote automatically.

### Retrain Existing Project (1 call)
Use `mloop_auto_train` — profiles data, trains with auto-time, lists results.

### Check Project Status (1 call)
Use `mloop_project_overview` — returns status, experiments, and production metrics.

### Detailed Step-by-Step (multiple calls)
1. `mloop_info` — understand data (or `mloop_analyze <aspect>` for one EDA dimension as JSON: profile, correlation, importance, outliers, distribution, series — `series` reads a column as an ordered series: ACF/PACF, ADF + KPSS, period)
2. `mloop_init` — create project
   - Record feature-engineering decisions from the analysis (policy only, no data change): `mloop_features_select` to drop/keep columns, `mloop_prep_plan` to declare scaling/normalization (each step's JSON reports its leakage `category`/`foldSafe`)
3. `mloop_train` — train model
4. `mloop_list` — review experiments
5. `mloop_promote` — promote best model
6. `mloop_predict` — run predictions

## Token-Saving Tips
- Prefer composite tools (`quick_start`, `auto_train`, `project_overview`) over individual calls
- Omit `time` parameter to use auto-time estimation
- Omit `dataFile` to use the default: `data.train` of `mloop.yaml`, else `datasets/train.csv` (`mloop_evaluate` and `mloop_explain` read `data.test` / `datasets/test.csv`, `mloop_predict` `data.predict` / `datasets/predict.csv`)
- Omit `modelName` to use default model

## Error Recovery

| Error | Recovery |
|-------|---------|
| "No mloop.yaml found" | Run `mloop_init` first |
| "Label column not found" | Run `mloop_info` to check column names |
| "Training failed" | Run `mloop_validate` to check config |
| "No production model" | Run `mloop_list` then `mloop_promote` |
