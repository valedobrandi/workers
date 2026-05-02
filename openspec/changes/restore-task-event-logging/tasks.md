## 1. Add Logging Functions to executor.ts

- [x] 1.1 Add `ensureLogsDir()` function that creates `logs/` directory if missing
- [x] 1.2 Add `logTaskEvent(taskId, message)` function that appends to `logs/errors.log` with ISO timestamp

## 2. Integrate Logging into ResidentWorker.run()

- [x] 2.1 Call `logTaskEvent()` at task start with context files
- [x] 2.2 Call `logTaskEvent()` on success with output snippet
- [x] 2.3 Call `logTaskEvent()` on failure with error message
- [x] 2.4 Wrap logging calls in try-catch to prevent worker crashes

## 3. Build and Verify

- [x] 3.1 Run `npm run build` to compile TypeScript
- [x] 3.2 Verify `logs/errors.log` contains entries with correct format
- [x] 3.3 LOGS_DIR variable is now used by logTaskEvent(); no cleanup needed
