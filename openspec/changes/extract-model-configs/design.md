## Context

Currently, model configurations (Claude, Copilot, different models, different CLI args, env vars) are hardcoded in `src/executor.ts` within the `WorkerPool` constructor. Each time you test a new configuration, you edit the hardcoded values and lose the previous setup. There's no central registry of tested configurations.

The goal is to move all configurations into a JSON file (`config/models.json`) that acts as a library/history of tested setups, with template variable support for secrets (env vars).

## Goals / Non-Goals

**Goals:**
- Centralize all model configurations in a single JSON file for easy discovery and reuse
- Support environment variable templating (e.g., `{{ OPENROUTER_API_KEY }}`) so configs can reference secrets without hardcoding them
- Allow self-contained configs: each entry includes everything needed (command, args, env vars, system prompt, metadata)
- Keep all historical configurations in one file with descriptive names and optional notes
- Enable quick switching between configs by selecting from the registry instead of editing code

**Non-Goals:**
- Runtime dynamic config loading (configs are selected at compile/build time by editing the executor selection)
- Config inheritance or shared defaults (keep every config fully self-contained, even with duplication)
- Validation framework or schema enforcement beyond JSON structure

## Decisions

**1. Single JSON file, one config per entry**
- All configs live in `config/models.json` (one file, not separate files)
- Each config is keyed by a descriptive name (e.g., `"claude-haiku-baseline"`, `"copilot-fast"`)
- Config structure:
  ```json
  {
    "configName": {
      "provider": "claude" | "copilot",
      "command": "string",
      "args": ["..."],
      "env": { "KEY": "value with {{ TEMPLATE_VAR }}" },
      "systemPrompt": "path/to/file.txt" | "inline string",
      "metadata": {
        "testedDate": "YYYY-MM-DD",
        "notes": "optional description"
      }
    }
  }
  ```

**2. Environment variable templating**
- Use `{{ VAR_NAME }}` syntax in string values (env vars, URLs, etc.)
- At runtime (executor startup), extract and replace all `{{ VAR_NAME }}` placeholders with actual env var values
- If a var is missing, throw an error with clear guidance
- Supports multiple vars per config

**3. System prompt handling**
- Store system prompts either inline (string) or as file paths
- If path: read from disk at executor startup
- If inline: use directly
- This allows reusing the same prompt across configs or customizing per config

**4. Selecting a config in executor**
- Pass the config name to the executor (hardcoded in the pool initialization for now)
- Load the selected config from the JSON registry
- Build the ProviderConfig from the loaded entry
- No dynamic selection at runtime; you rebuild to switch

**5. No shared defaults or inheritance**
- Keep configs fully self-contained even if duplicated
- Rationale: clarity and independence; each config is a complete snapshot
- Trade-off: some duplication, but easier to reason about

## Risks / Trade-offs

**[Risk]** Configs become out of sync with actual CLI/model behavior
→ **Mitigation**: Add a metadata field for version/date tested; include notes on what was tested; keep configs that worked.

**[Risk]** Env var injection happens at executor startup; if a var is missing, the pool fails to init
→ **Mitigation**: Fail loudly with error message listing all required vars; document required env vars in README.

**[Risk]** Duplication makes updating multiple similar configs tedious
→ **Mitigation**: This is intentional per your requirement. When updating multiple configs, use find/replace in your editor.

**[Trade-off]** JSON vs TypeScript for configs
- JSON chosen for clarity and editability without rebuilds
- TypeScript would be more type-safe but requires recompilation to try new configs

## Migration Plan

1. Create `config/models.json` with current hardcoded configs as initial entries
2. Create a config loader function in executor.ts that reads the JSON and applies template substitution
3. Update `WorkerPool` constructor to accept a config name parameter
4. Update initialization of the pool to use the loaded config instead of hardcoded values
5. Test with existing configs to ensure behavior is identical
6. Commit the registry and update the README with instructions for adding new configs
