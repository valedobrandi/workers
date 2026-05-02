## 1. Create Configuration Registry

- [ ] 1.1 Create `config/models.json` with current hardcoded configurations (claude-haiku and copilot) as initial entries
- [ ] 1.2 Add descriptive names for each configuration (e.g., `"claude-haiku-baseline"`, `"copilot-default"`)
- [ ] 1.3 Structure each entry with: provider, command, args, env, systemPrompt, metadata fields
- [ ] 1.4 Document notes field in metadata for each configuration

## 2. Implement Configuration Loader

- [ ] 2.1 Create `src/config.ts` module with responsibility: load and parse model configurations with environment variable template substitution
- [ ] 2.2 Implement `loadModelConfig(configName: string)` function that reads from `config/models.json`
- [ ] 2.3 Implement template variable replacement: find all `{{ VAR_NAME }}` patterns and replace with environment variable values
- [ ] 2.4 Add error handling for missing environment variables with clear error messages listing required vars
- [ ] 2.5 Add error handling for missing or invalid configuration names with available options listed
- [ ] 2.6 Handle systemPrompt: if string path, read file; if inline string, use directly

## 3. Integrate Configuration Loader into Executor

- [ ] 3.1 Update `WorkerPool` constructor to accept a `configName` parameter instead of hardcoded configs
- [ ] 3.2 Replace hardcoded ProviderConfig creation with call to `loadModelConfig(configName)`
- [ ] 3.3 Build ProviderConfig objects from loaded configurations for each worker in the pool
- [ ] 3.4 Update default initialization to use `"claude-haiku-baseline"` configuration name
- [ ] 3.5 Remove hardcoded configuration code from executor (lines 187-208 approximately)

## 4. Testing and Verification

- [ ] 4.1 Run `npm run build` to compile TypeScript changes
- [ ] 4.2 Start dev server with `npm run dev` and verify MCP server starts without errors
- [ ] 4.3 Test with existing configurations to confirm behavior matches previous hardcoded setup
- [ ] 4.4 Verify environment variable substitution works by testing with a config containing template variables
- [ ] 4.5 Test error cases: missing env var, invalid config name, missing system prompt file
- [ ] 4.6 Add a test configuration to the registry and verify it can be loaded and selected

## 5. Documentation and Cleanup

- [ ] 5.1 Update README with instructions for adding new model configurations to the registry
- [ ] 5.2 Document required environment variables and their purpose in config/models.json comments
- [ ] 5.3 Verify no dead code remains from removed hardcoded configurations
- [ ] 5.4 Commit the change with clear message referencing the new model config library capability
