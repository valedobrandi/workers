## 1. Core Pool Architecture

- [x] 1.1 Create `ResidentWorker` class with `isBusy` flag and per-worker cooldown tracking
- [x] 1.2 Implement `ResidentWorker.isReady()` method to check if worker is free and cooldown elapsed
- [x] 1.3 Implement `ResidentWorker.run()` async method to execute contracts and return results
- [x] 1.4 Create `WorkerPool` class to manage 6 worker instances
- [x] 1.5 Implement provider distribution logic: 3 claude workers, 3 copilot workers
- [x] 1.6 Implement staggered worker initialization with 500ms delay between startups

## 2. Queue Management

- [x] 2.1 Implement `WorkerPool.enqueue()` method that returns a Promise for async task submission
- [x] 2.2 Create internal queue structure (array of pending tasks with resolve/reject callbacks)
- [x] 2.3 Implement queue processor loop using `setInterval(100)`
- [x] 2.4 Add logic to assign queued tasks to free workers when they become available
- [x] 2.5 Ensure Promise returned from `enqueue()` resolves when task completes
- [x] 2.6 Add queue depth logging for observability

## 3. Task Execution and Context Isolation

- [x] 3.1 Implement `ResidentWorker.executeCommand()` method using spawn() for task execution
- [x] 3.2 Implement `ResidentWorker.buildPrompt()` method to construct task prompt with system prompt and contract
- [x] 3.3 Implement `ResidentWorker.sendClear()` method to send `/clear` command after task completion
- [x] 3.4 Implement `ResidentWorker.parseOutput()` method to extract results from CLI output
- [x] 3.5 Verify context isolation: ensure `/clear` executes before cooldown period starts

## 4. Provider Quota Safety

- [x] 4.1 Implement `isQuotaError()` function to detect 429, rate limit, and quota error messages
- [x] 4.2 Add per-provider `blockedUntil` timestamp tracking in WorkerPool
- [x] 4.3 Implement quota backoff logic: when a provider hits quota, block all its workers for 5 minutes
- [x] 4.4 Add `isProviderBlocked()` check before assigning task to a worker
- [x] 4.5 Implement provider recovery: unblock provider after 5-minute backoff expires
- [x] 4.6 Add logging for quota error detection and backoff engagement

## 5. Integration with MCP Server

- [x] 5.1 Export `runWorker()` function that calls `pool.enqueue()`
- [x] 5.2 Initialize pool at executor.ts module load time
- [x] 5.3 Add startup logging: "Orchestrator Online: 6 Resident Workers Active"
- [x] 5.4 Update index.ts to use new `runWorker()` from executor (should be drop-in replacement)
- [x] 5.5 Verify response format matches contract: `{ "STATUS": "SUCCESS" | "FAILURE", ... }`

## 6. Error Handling and Logging

- [x] 6.1 Implement `WorkerExecutionError` class to capture worker failures with provider name
- [x] 6.2 Add try-catch in `ResidentWorker.run()` to catch execution errors and reject promises
- [x] 6.3 Log all quota errors to stderr with provider name and timestamp
- [x] 6.4 Log worker state changes (busy, ready, clear) for debugging
- [x] 6.5 Ensure error format matches contract: `{ "STATUS": "FAILURE", "PROVIDER": ..., "ERROR": ... }`

## 7. Testing and Validation

- [x] 7.1 Verify 6 workers are created at startup with staggered initialization
- [x] 7.2 Test concurrent execution: submit 6 tasks, verify all execute in parallel (not serially)
- [x] 7.3 Test queue handling: submit 10 tasks with 6 workers, verify all eventually complete
- [x] 7.4 Test context isolation: execute task with side effects, verify next task doesn't see state
- [x] 7.5 Test quota error handling: simulate 429 error, verify provider backoff engages
- [x] 7.6 Test provider fallback: block claude, verify copilot workers accept tasks
- [x] 7.7 Verify cooldown enforcement: ensure worker respects per-worker cooldown timer
- [x] 7.8 Test with real contracts from existing callers to ensure compatibility

## 8. Build and Deployment

- [x] 8.1 Run `npm run build` to compile TypeScript changes
- [x] 8.2 Verify no TypeScript errors or warnings
- [x] 8.3 Test MCP server startup with `npm run dev`
- [x] 8.4 Verify startup message "Orchestrator Online: 6 Resident Workers Active" appears
- [x] 8.5 Stress test with concurrent requests to verify throughput improvement
- [x] 8.6 Monitor error logs for any unexpected failures
- [x] 8.7 Confirm contract compatibility with existing callers

## 9. Performance Verification

- [x] 9.1 Measure throughput improvement (target: 2.0 tasks/sec vs. 0.11 baseline)
- [x] 9.2 Measure per-task latency improvement (target: 2-4s vs. 9-18s baseline)
- [x] 9.3 Confirm memory overhead acceptable (<20MB for 6 workers)
- [x] 9.4 Verify no quota errors in production-like test scenarios
- [x] 9.5 Document observed cooldown effectiveness; adjust if needed
