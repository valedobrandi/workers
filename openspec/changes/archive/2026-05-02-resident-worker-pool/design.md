## Context

The MCP server currently uses a `RoundRobinScheduler` with two `ProviderLane` instances (claude and copilot), each maintaining a serial queue with a 9-second cooldown between executions. This architecture:

- **Current throughput**: ~0.11 tasks/second (one task per lane every 18 seconds)
- **Current latency**: 9-18s per task (includes mandatory cooldown + spawn overhead)
- **Spawn overhead**: Each task spawns a fresh process (1-2s), including CLI startup and authentication
- **Bottleneck**: The 9s cooldown exists to prevent quota errors but prevents any parallelism

The RoundRobinScheduler cannot handle concurrent requests efficiently because task execution is inherently sequential within each lane.

## Goals / Non-Goals

**Goals:**
- Increase throughput from 0.11 to 2.0+ tasks/second via parallelism
- Reduce per-task latency from 9-18s to 2-4s
- Eliminate cold-start process spawn overhead (1-2s per task)
- Maintain quota safety with per-provider backoff logic
- Preserve contract compatibility (input/output shapes unchanged)
- Ensure context isolation between tasks (no state leakage)

**Non-Goals:**
- Switch to persistent REPL sessions (remain on CLI spawning for now)
- Implement adaptive cooldown based on observed quota patterns
- Add metrics/observability infrastructure (logging only)
- Support dynamic pool sizing or auto-scaling
- Change the contract validation or system prompt logic

## Decisions

### Decision 1: Pool Size = 6 Workers (3 per Provider)

**Choice**: Initialize exactly 6 worker instances at startup: 3 for claude, 3 for copilot.

**Rationale:**
- With 2 providers, 3 per provider allows parallel execution while avoiding "all eggs in one basket" if one provider hits quota
- 6 is small enough to control memory overhead (~1.5MB per worker process) but large enough to exploit concurrency
- Allows up to 3 concurrent tasks per provider without blocking (hitting 6 concurrent limit)

**Alternatives Considered:**
- 2 workers (one per provider): Less parallelism, defeats purpose of the refactor
- 10+ workers: Higher memory overhead, diminishing returns on API quota protection
- Dynamic sizing: Adds complexity; fixed pool is simpler and predictable

### Decision 2: Per-Worker Cooldown (3000ms) vs. Global Cooldown

**Choice**: Replace the global 9s cooldown with per-worker 3s cooldown. Each worker tracks its own `lastUsed` timestamp.

**Rationale:**
- With 6 independent workers, a global cooldown is wasteful—Worker A shouldn't block Worker B
- 3s cooldown per worker is conservative (prevents slamming a single provider) yet distributed
- If all 6 workers are running concurrently with 3s cooldown, effective provider rate is 6 tasks per 3s = 2 tasks/sec
- 3s gives quota protection without starving concurrency

**Alternatives Considered:**
- Keep 9s global: No improvement; serializes everything
- Remove cooldown entirely: Risky; could trigger quota errors immediately
- Adaptive cooldown: Too complex; start with fixed value and tune based on production metrics

### Decision 3: Queue Processor via setInterval(100ms)

**Choice**: Implement a simple event loop using `setInterval(100)` that checks for free workers and assigns queued tasks.

**Rationale:**
- Simple, non-blocking approach
- 100ms polling interval ensures responsive task distribution without tight CPU spin
- Avoids complex event emitter patterns; readable and maintainable
- Sufficient for expected task arrival rates

**Alternatives Considered:**
- EventEmitter-based: More "Node-native" but adds complexity
- Direct Promise chain (like current code): Loses parallelism benefit; workers block on queues
- async/await task distribution: Similar to current approach; doesn't solve concurrency issue

### Decision 4: Context Isolation via `/clear` Command

**Choice**: After each task completes, the worker sends a `/clear` command to the provider before accepting the next task.

**Rationale:**
- Simple integration point: works with existing CLI providers
- Ensures each task starts with a clean environment (no variable leakage, no auth bleed)
- Non-invasive: doesn't require persistent REPL or session management

**Alternatives Considered:**
- Spawn a fresh process per task: Negates the entire "warm pool" benefit
- Session reset hooks: Requires provider-specific code; less portable
- No context reset: Risky; state could leak between tasks

### Decision 5: Staggered Worker Initialization

**Choice**: Initialize workers with 500ms delay between each startup.

**Rationale:**
- Prevents a thundering herd of authentication calls at startup
- If all 6 workers authenticate simultaneously, might trigger a 429 before processing any tasks
- 500ms delay means startup takes ~3s total (acceptable for server init)

**Alternatives Considered:**
- No stagger: Risk of quota spike during initialization
- Longer stagger (5s+): Server startup becomes slow

## Risks / Trade-offs

| Risk | Impact | Mitigation |
|------|--------|-----------|
| **All workers hit quota simultaneously** | Brief period where all 6 workers are blocked | Per-provider quota backoff handles this; queue accumulates tasks; recovery after 5min |
| **Memory overhead of 6 processes** | Each worker process ~1.5MB; total ~9MB extra | Acceptable overhead; monitor in production |
| **100ms polling latency in queue processor** | Up to 100ms delay before task starts execution | Negligible compared to 2-4s typical task time; can reduce to 50ms if needed |
| **Context isolation incomplete** | If `/clear` command fails, next task sees stale state | Logging will catch failed clears; fallback: spawn fresh process if clear fails |
| **Cooldown value too aggressive** | 3s cooldown still creates bottleneck under high load | Start at 3s; reduce to 2s or 1s in production if quota errors don't occur |
| **Cooldown value too lenient** | Aggressive parallelism triggers quota errors | Quota backoff logic handles; rate limits only affected provider; others continue |

## Migration Plan

1. **Deploy executor.ts changes**:
   - Replace `RoundRobinScheduler` + `ProviderLane` with `WorkerPool` + `ResidentWorker`
   - Initialize pool at module load time
   
2. **Update index.ts**:
   - Add pool initialization logging: "Orchestrator Online: 6 Resident Workers Active"
   - No changes to MCP tool definitions or request handlers

3. **Testing**:
   - Verify 6 workers are created at startup
   - Send 10 concurrent tasks; confirm all complete without blocking
   - Simulate quota error; verify quota backoff logic works
   - Check context isolation: execute Task A with side effects, Task B should not see them

4. **Rollback**:
   - Revert executor.ts to previous RoundRobinScheduler implementation
   - Server will return to 0.11 tasks/sec throughput but loses any in-flight benefits
   - No state migration needed (workers are ephemeral)

## Open Questions

1. **Actual spawn overhead measurement**: Is it really 1-2s? Should we profile to confirm?
2. **Quota error frequency in production**: Once deployed, monitor for 429 errors; may need cooldown adjustment
3. **Memory footprint impact**: Does 6 concurrent processes on target deployment environment exceed memory budgets?
4. **Context cleanup robustness**: Does `/clear` work reliably with both claude and copilot CLIs?
5. **Pool draining on shutdown**: Should we gracefully drain the queue before shutdown, or terminate workers immediately?
