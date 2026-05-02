## Context

The logging feature was present in commit 9809124 but was accidentally removed during the refactor to the resident worker pool architecture (commit daaf2d2). The `LOGS_DIR` variable still exists but is unused. We now have 6 concurrent workers processing tasks from a queue, and each worker needs to log its execution lifecycle.

## Goals / Non-Goals

**Goals:**
- Restore persistent file logging to `logs/errors.log`
- Log task start, success, and failure events with timestamps and context
- Use a clearer, more honest function name than the previous `logError()`
- Keep the implementation simple and non-invasive (no architectural changes)

**Non-Goals:**
- Don't redesign logging for the queue/pool architecture (queue depth, worker utilization, etc.)
- Don't add new capabilities beyond restoring the previous pattern
- Don't create per-worker log files or rolling archives
- Don't modify the external API or response shape

## Decisions

### 1. Location: Module-level functions in executor.ts
**Decision**: Add `ensureLogsDir()` and `logTaskEvent()` as module-level functions in executor.ts, not as methods on ResidentWorker.

**Rationale**: Keeps logging concerns separate from worker lifecycle. Makes the functions available at module scope for initialization and testing.

**Alternative considered**: Add logging as methods on ResidentWorker — would tightly couple logging to the worker class and make it harder to test independently.

### 2. Function name: `logTaskEvent()` instead of `logError()`
**Decision**: Rename to `logTaskEvent(taskId, message)` for clarity.

**Rationale**: The old `logError()` was called for both success and failure, so the name was misleading. `logTaskEvent()` is more honest about what it does.

### 3. Call sites: Synchronous, best-effort
**Decision**: Call `logTaskEvent()` synchronously from ResidentWorker.run() at three points:
- START: When the task begins
- SUCCESS: After execution completes successfully
- FAILED: In the catch block on error

**Rationale**: Simple, synchronous I/O is acceptable for logging and avoids complexity. Best-effort: if a log write fails, we log to stderr and continue (don't crash the worker).

### 4. Format: ISO 8601 timestamps, 6-digit task ID
**Decision**: Use format `[YYYY-MM-DDTHH:MM:SS.sssZ] [TASK-xxxxxx] message`

**Rationale**: Human-readable, sortable, matches the old pattern. Consistent with existing stderr logging.

### 5. Directory initialization: Lazy with safeguard
**Decision**: Call `ensureLogsDir()` in `logTaskEvent()` before writing, with a check to avoid repeated stat() calls.

**Rationale**: `logs/` already exists, but defensive coding ensures it's safe even if deleted. Simple and non-invasive.

## Risks / Trade-offs

| Risk | Mitigation |
|------|-----------|
| File I/O failure (permission denied, disk full) | Wrap in try-catch, log to stderr, continue. Logging is best-effort and shouldn't crash workers. |
| Log file grows unbounded | Documented as user concern. Can be rotated manually or via cron. Not in scope for this change. |
| Concurrent writes from 6 workers | Node.js fs.appendFileSync is atomic at the OS level. Safe for multiple processes writing to one file. |

**Trade-off**: Synchronous I/O could block worker execution briefly. Justified because: (1) appending is fast, (2) occursoutside the critical task execution path, (3) simplicity > micro-optimization for a diagnostic feature.

## Implementation Notes

- Remove the unused `LOGS_DIR` variable declaration after functions are in place (or keep it for clarity—low priority)
- The `ensureLogsDir()` function should be idempotent (safe to call multiple times)
- Call `logTaskEvent()` from the catch block and finally block to capture all paths
