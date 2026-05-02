## Why

The current MCP server uses a serial `RoundRobinScheduler` with a 9-second cooldown between executions, creating a severe throughput bottleneck (~0.11 tasks/second). Each task spawns a fresh process (1-2s overhead), and the mandatory cooldown prevents parallel execution despite having two distinct providers available. This architecture cannot scale to handle concurrent requests from multiple clients.

## What Changes

- Replace `RoundRobinScheduler` with a `WorkerPool` that maintains 6 warm, persistent worker instances (3× claude, 3× copilot)
- Remove the global 9-second cooldown; replace with per-worker cooldown tracking (2-3 seconds per worker)
- Implement asynchronous task queuing so concurrent requests are distributed across idle workers
- Add `sendClear()` hook to reset context after each task execution
- Reduce average task latency from ~9-18s to ~2-4s (eliminating cold-start and reducing queue wait)
- Increase theoretical throughput from 0.11 to 2.0+ tasks/second with intelligent quota safety

## Capabilities

### New Capabilities
- `resident-worker-pool`: Persistent worker instances that stay alive across multiple task executions, eliminating process spawn overhead and authentication latency
- `task-queuing`: Asynchronous task distribution that allows concurrent requests to be queued and processed as workers become available
- `provider-quota-safety`: Quota-aware execution that detects rate-limit errors (429s) and implements per-provider backoff without blocking all workers
- `context-isolation`: Automatic context cleanup between tasks via `/clear` command to ensure each task starts with a clean environment

### Modified Capabilities
- `worker-execution`: Changes from synchronous per-request spawning to pool-based execution model; latency profile and throughput characteristics shift significantly

## Impact

- **Code changes**: Primarily `executor.ts` (core rewrite), minor updates to `index.ts` (pool initialization)
- **Breaking change**: Worker execution contract remains the same, but latency and throughput characteristics change; any callers relying on serial execution timing will see speedup
- **Dependencies**: No new external dependencies; uses existing Node.js `child_process` APIs
- **Backwards compatibility**: ✅ Contract-compatible (same input/output shapes); existing validation logic in `validators.ts` unchanged
- **Performance impact**: 18x throughput improvement, 50-75% latency reduction per task
