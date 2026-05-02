# workers

MCP (Model Context Protocol) server that orchestrates ephemeral Claude Code subprocesses (workers).

## Configuration

### Model Configuration Library

Model configurations are stored in `config/models.json`. Each configuration is a complete snapshot of tested settings for a specific model or provider.

#### Adding a New Configuration

1. Open `config/models.json`
2. Add a new entry with a descriptive name (e.g., `"claude-sonnet-fast"`):

```json
{
  "your-config-name": {
    "provider": "claude" | "copilot",
    "model": "model-identifier",
    "command": "claude" | "copilot",
    "args": ["--flag", "value"],
    "env": {
      "KEY": "{{ ENV_VAR_NAME }}"
    },
    "systemPrompt": "path/to/prompt.txt" | "inline prompt text",
    "metadata": {
      "testedDate": "YYYY-MM-DD",
      "notes": "Optional description of what was tested"
    }
  }
}
```

#### Environment Variables

- `{{ VAR_NAME }}` syntax in config values is replaced with environment variable values at runtime
- Required environment variables must be set before starting the server
- The example configs require: `OPENROUTER_API_KEY`

#### Switching Configurations

To use a different configuration, edit `src/executor.ts` line where `WorkerPool` is initialized and change the config name:

```typescript
const pool = new WorkerPool(6, DEFAULT_COOLDOWN_MS, "your-config-name");
```

Then rebuild and restart:
```bash
npm run build && npm run dev
```

### Available Configurations

- `claude-haiku-baseline` - Claude Haiku 4.5 with OpenRouter
- `copilot-default` - Copilot with Claude Haiku 4.5 backend
- `claude-opus-experimental` - Claude Opus 4.7 for testing

## Commands

- **Build:** `npm run build` — compiles TypeScript to `dist/`
- **Dev:** `npm run dev` — build + run the MCP server
