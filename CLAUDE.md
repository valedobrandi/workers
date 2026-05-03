
# Directory Structure

```
.
├── src/
│   ├── index.ts           # MCP server entry; registers tools
│   ├── executor.ts        # Spawns worker subprocesses
│   ├── validators.ts      # Input validation
│   ├── contracts.ts       # TypeScript types
│   └── prompts/
│       ├── reader.txt     # System prompt for read workers
│       └── writer.txt     # System prompt for write workers
├── dist/                  # Compiled output (TypeScript → JavaScript)
├── package.json
├── tsconfig.json
└── node_modules/
```
## Build Command

```bash
npm run build
```

Compiles TypeScript in `src/` to JavaScript in `dist/`.