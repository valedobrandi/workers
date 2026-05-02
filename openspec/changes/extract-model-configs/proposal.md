## Why

You've experimented with many model configurations (Claude, Copilot, different versions, different settings) but currently lose the tested configurations each time you try something new. Model configurations are hardcoded in the executor and overwritten when you test a new setup. This creates friction in comparing what works and prevents building on past experiments.

## What Changes

- Extract model configurations from hardcoded executor code into a centralized JSON configuration library (`config/models.json`)
- Add support for environment variable templating (e.g., `{{ OPENROUTER_API_KEY }}`) in configs, allowing configs to be complete and self-contained
- Enable quick switching between tested configurations by loading from the registry instead of editing executor code
- Keep all historical configurations in one file with descriptive names and notes for documentation

## Capabilities

### New Capabilities
- `model-config-library`: Store and manage model configurations (Claude, Copilot, variants) in a centralized JSON registry where each config includes command, CLI args, environment variables, system prompt, and metadata

### Modified Capabilities
- None

## Impact

- `src/executor.ts`: Will import and use the model config library instead of hardcoding ProviderConfig objects
- `config/models.json`: New file containing the configuration registry
- Workflow: Instead of editing executor.ts to try a new model, you select from the registry and rebuild
