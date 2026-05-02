## ADDED Requirements

### Requirement: Quota error detection
The system SHALL detect rate-limit and quota errors from provider responses.

#### Scenario: 429 errors are recognized
- **WHEN** a worker receives a response with HTTP 429 or "quota" in error message
- **THEN** the error is classified as a quota error

#### Scenario: Rate-limit messages are detected
- **WHEN** error message contains "rate limit" or "out of extra usage"
- **THEN** the error is classified as a quota error

#### Scenario: Non-quota errors are not blocked
- **WHEN** a task fails with a non-quota error (e.g., timeout, invalid input)
- **THEN** the error is returned to the caller without triggering quota backoff

### Requirement: Per-provider quota backoff
When a quota error occurs, the system SHALL implement per-provider backoff without blocking other providers.

#### Scenario: Quota error blocks only affected provider
- **WHEN** claude provider hits a 429 quota error
- **THEN** claude workers are blocked for 5 minutes, but copilot workers continue accepting tasks

#### Scenario: Copilot continues during claude backoff
- **WHEN** claude is in quota backoff and a task arrives
- **THEN** the task can be assigned to an available copilot worker

#### Scenario: Provider recovers after backoff period
- **WHEN** 5 minutes have elapsed since quota error
- **THEN** the blocked provider's workers can accept new tasks again

### Requirement: Quota backoff awareness
Workers MUST be aware of their provider's backoff state before accepting tasks.

#### Scenario: Worker checks provider backoff before accepting task
- **WHEN** a worker is free and a task is available
- **THEN** the worker checks if its provider is in quota backoff before starting

#### Scenario: Backoff blocks worker assignment
- **WHEN** a provider is in quota backoff
- **THEN** its workers are not offered new tasks (even if they are technically free)

#### Scenario: Task waits for available non-blocked worker
- **WHEN** all claude workers are blocked and tasks are queued
- **THEN** tasks are assigned to copilot workers instead

### Requirement: Quota safety logging
The system SHALL log quota errors and backoff events for observability.

#### Scenario: Quota error is logged to stderr
- **WHEN** a quota error is detected
- **THEN** a message is written to stderr identifying the provider and error

#### Scenario: Backoff engagement is logged
- **WHEN** a provider enters quota backoff
- **THEN** a log message indicates which provider is blocked and for how long
