---
date: 2026-05-02
branch: main
---

## Why

The logging feature was accidentally removed when the executor was refactored to use the resident worker pool architecture (commit daaf2d2). Persistent file logging to `logs/errors.log` is valuable for auditing task execution, debugging worker failures, and maintaining a historical record. This change restores that capability with a renamed, clearer API.

## What Changes

- Add `ensureLogsDir()` and `logTaskEvent()` functions to executor.ts
- Call `logTaskEvent()` from ResidentWorker at key lifecycle points: task start, success, and failure
- Restore persistent logging to `logs/errors.log` with ISO timestamps, task IDs, and execution snippets
- Remove unused `LOGS_DIR` variable declaration

## Capabilities

### New Capabilities
- `task-event-logging`: Persistent file-based logging of worker execution events (start, success, failure) with timestamps and context snippets

### Modified Capabilities

## Impact

- **Modified files**: `src/executor.ts` (ResidentWorker class, module-level utilities)
- **New file writes**: `logs/errors.log` (appended to on each task event)
- **No API changes**: Internal implementation detail; no external contract changes
