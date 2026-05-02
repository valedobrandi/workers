## ADDED Requirements

### Requirement: Worker pool initialization
The system SHALL initialize 6 resident worker instances at startup, with staggered initialization to prevent auth spikes.

#### Scenario: Pool starts with 6 warm workers
- **WHEN** MCP server initializes
- **THEN** 6 WorkerInstance objects are created with 500ms delay between each initialization

#### Scenario: Workers maintain provider distribution
- **WHEN** pool is created
- **THEN** 3 workers use the claude provider and 3 use copilot provider

### Requirement: Worker readiness state
Each worker SHALL track its own readiness state (busy flag + cooldown timer) independently.

#### Scenario: Worker marked busy during execution
- **WHEN** a task is assigned to a free worker
- **THEN** the worker's isBusy flag is set to true immediately

#### Scenario: Worker cooldown prevents premature reuse
- **WHEN** a worker completes a task and its cooldown period is active
- **THEN** the worker's isReady() method returns false until cooldown expires

#### Scenario: Worker becomes ready after cooldown
- **WHEN** a worker's cooldown period elapses
- **THEN** the worker's isReady() method returns true (assuming not busy)

### Requirement: Per-worker cooldown management
The system SHALL maintain a per-worker cooldown timer (default 3000ms) rather than a global cooldown.

#### Scenario: Cooldown timer tracks last execution time
- **WHEN** a worker completes task execution
- **THEN** its lastUsed timestamp is updated to the current time

#### Scenario: Cooldown timer is worker-local
- **WHEN** Worker A finishes a task and enters cooldown
- **THEN** Worker B can immediately start a new task without waiting for Worker A's cooldown

### Requirement: Persistent worker instances
Worker instances SHALL remain alive and ready across multiple task executions (no spawn-on-demand).

#### Scenario: Worker handles multiple sequential tasks
- **WHEN** Worker 1 completes Task A
- **THEN** Worker 1 can immediately be assigned Task B (after cooldown) without re-spawning

#### Scenario: Worker maintains consistent environment
- **WHEN** a worker executes multiple tasks in sequence
- **THEN** each task starts with a clean context (via context-isolation feature)
