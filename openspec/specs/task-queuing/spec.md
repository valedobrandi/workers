## ADDED Requirements

### Requirement: Task queue management
The system SHALL maintain a FIFO queue for tasks waiting for available workers.

#### Scenario: Task is queued when all workers busy
- **WHEN** a new task arrives and all 6 workers are busy
- **THEN** the task is added to the queue in FIFO order

#### Scenario: Queue processes in order
- **WHEN** multiple tasks are queued
- **THEN** they are processed in the order they were enqueued

#### Scenario: No task is dropped due to queue
- **WHEN** a task is enqueued
- **THEN** it is guaranteed to eventually execute (stored until a worker is free)

### Requirement: Asynchronous task distribution
The system SHALL distribute tasks from the queue to free workers without blocking the MCP server.

#### Scenario: Queue processor runs continuously
- **WHEN** the WorkerPool is initialized
- **THEN** a queue processor loop starts (checking every 100ms for free workers)

#### Scenario: Task moves from queue to worker
- **WHEN** a worker becomes free (isReady() returns true) and the queue is not empty
- **THEN** the next task in the queue is assigned to that worker

#### Scenario: MCP server does not block on task completion
- **WHEN** a task is submitted to the pool via runWorker()
- **THEN** the method returns a Promise without waiting for task completion

#### Scenario: Caller receives result via Promise
- **WHEN** a task completes execution
- **THEN** the Promise returned to the caller resolves with the result

### Requirement: Task enqueue interface
The WorkerPool SHALL provide an enqueue method that returns a Promise for async task submission.

#### Scenario: Enqueue returns immediately with Promise
- **WHEN** a task contract is passed to pool.enqueue()
- **THEN** a Promise is returned immediately (before task executes)

#### Scenario: Promise resolves with execution result
- **WHEN** the queued task completes
- **THEN** the Promise resolves with the task's output in the expected JSON format

#### Scenario: Promise rejects on task failure
- **WHEN** a task fails during execution
- **THEN** the Promise rejects with an error containing failure details

### Requirement: Queue visibility
The system SHALL track queue depth for monitoring and observability.

#### Scenario: Queue depth available for monitoring
- **WHEN** tasks are queued
- **THEN** the current queue length can be inspected (for logging/metrics)
