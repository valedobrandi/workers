  ## Commands

  - **Build:** `npm run build` — compiles TypeScript to `dist/`
  - **Dev:** `npm run dev` — build + run the MCP server

  After any code change, run `npm run build` before testing. The MCP server runs from `dist/index.js`.

  ## Architecture

  This is an **MCP (Model Context Protocol) server** that orchestrates ephemeral Claude Code subprocesses (workers). It exposes two tools to MCP
  clients: `read_files` and `write_files`.

  ### Request Flow

  MCP Client → index.ts (validate) → executor.ts (spawn claude code) → file system

  ### Key Files

  - `src/index.ts` — MCP server entry; registers `read_files` and `write_files` tools, routes calls to `runWorker()`.
  - `src/executor.ts` — Spawns `claude code --model claude-haiku-4-5-20251001` via `execSync`. Injects a system prompt from `src/prompts/` and restricts
   tools (`Read` for reads; `Write`/`Edit`/`MultiEdit` for writes). Timeout: 120 s.
  - `src/validators.ts` — Validates the incoming contract; throws on missing or invalid fields.
  - `src/contracts.ts` — TypeScript types: `ReadContract`, `WriteContract`, `Contract`.
  - `src/prompts/reader.txt` / `writer.txt` — System prompts injected into worker subprocesses; define worker behavior and expected JSON response shape.

  ### Worker Isolation

  Read workers receive only the `Read` tool. Write workers receive `Write`, `Edit`, and `MultiEdit`. Workers are stateless — each invocation is a fresh
  subprocess with no shared state.

  ### Response Shape

  Both tools return a JSON string:
  ```json
  { "STATUS": "SUCCESS" | "FAILURE", "OPERATION": "read" | "write", "WORKER_OUTPUT": "..." }

  Stale File

  contracts.ts exists at both the repo root and under src/. Only src/contracts.ts is compiled. The root-level copy is unused.
  
