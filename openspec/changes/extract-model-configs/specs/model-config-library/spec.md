## ADDED Requirements

### Requirement: Model configuration registry storage
The system SHALL store model configurations (for different providers, versions, and tested settings) in a centralized JSON registry that persists configurations across runs.

#### Scenario: Load a named configuration
- **WHEN** the executor initializes with a specified configuration name
- **THEN** the system loads the matching configuration from the registry

#### Scenario: Configuration not found
- **WHEN** a configuration name does not exist in the registry
- **THEN** the system raises an error with the available configuration names listed

#### Scenario: Access configuration properties
- **WHEN** a configuration is loaded
- **THEN** the system provides access to all properties: provider name, command, CLI arguments, environment variables, system prompt, and metadata

### Requirement: Self-contained configuration entries
Each configuration entry in the registry SHALL be fully self-contained and include all necessary information to execute workers without additional lookups or defaults.

#### Scenario: Configuration includes all execution details
- **WHEN** a configuration is selected
- **THEN** it includes: command name, CLI arguments, environment variables, system prompt (inline or path), provider identifier, and optional metadata

#### Scenario: No configuration inheritance
- **WHEN** loading configurations from the registry
- **THEN** each configuration is independent and does not inherit from shared defaults

### Requirement: Environment variable template substitution
The system SHALL support template syntax in configuration values to inject environment variables at executor initialization time.

#### Scenario: Single environment variable injection
- **WHEN** a configuration contains a value with `{{ VAR_NAME }}` syntax
- **THEN** the system replaces `{{ VAR_NAME }}` with the corresponding environment variable value before using the configuration

#### Scenario: Multiple variables in a configuration
- **WHEN** a configuration contains multiple template variables (e.g., `{{ API_KEY }}` and `{{ BASE_URL }}`)
- **THEN** the system replaces all template variables with their corresponding environment variable values

#### Scenario: Missing required environment variable
- **WHEN** a template variable references an environment variable that is not set
- **THEN** the system raises an error identifying the missing variable and the configuration that requires it

### Requirement: Configuration metadata
Each configuration entry SHALL include optional metadata to document testing context and facilitate discovery.

#### Scenario: Metadata access
- **WHEN** a configuration is loaded
- **THEN** metadata fields (if present) are accessible, including tested date and notes

#### Scenario: Metadata is optional
- **WHEN** loading a configuration without metadata
- **THEN** the system loads successfully without requiring metadata fields
