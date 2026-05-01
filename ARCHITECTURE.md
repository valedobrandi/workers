# MCP Workers Architecture - Corrected Implementation

**Status:** ✅ Properly Architected  
**Date:** 2026-04-30

## The Right Design

The MCP workers tool is **not a direct file executor**. It's an **orchestrator that delegates work to Claude Code instances**.

### Architecture Diagram

```
Client (write_files MCP call)
         ↓
    MCP Server (index.ts)
         ↓
  Contract Validation
         ↓
  Executor (runWorker)
         ↓
  ┌──────────────────────┐
  │  Claude Code Worker  │
  │  (Haiku 4.5)         │
  │  Tools: Read/Write   │
  │  Prompt: reader/writer.txt
  └──────────────────────┘
         ↓
  File System Operations
```

## How It Works

### For Read Operations

```
write_files(target_files=["/path/file.py"])
         ↓
MCP validates contract
         ↓
Executor spawns:
  claude code --model claude-haiku-4-5-20251001 \
    --tools "Read" \
    --system-prompt "$(cat reader.txt)" \
    < "Read /path/file.py"
         ↓
Claude Code reads file using Read tool
         ↓
Returns file content to MCP
         ↓
MCP returns result to client
```

### For Write Operations

```
write_files(target_files=["/path/file.py"], instructions="...")
         ↓
MCP validates contract
         ↓
Executor spawns:
  claude code --model claude-haiku-4-5-20251001 \
    --tools "Write" \
    --system-prompt "$(cat writer.txt)" \
    < "Apply modifications to /path/file.py: ..."
         ↓
Claude Code modifies file using Write tool
         ↓
Returns change summary to MCP
         ↓
MCP returns result to client
```

## Implementation Details

### Files Structure

```
workers/
├── src/
│   ├── index.ts          # MCP server entry point
│   ├── executor.ts       # Spawns Claude Code workers
│   ├── validators.ts     # Contract validation
│   ├── contracts.ts      # Type definitions
│   └── prompts/
│       ├── reader.txt    # System prompt for read worker
│       └── writer.txt    # System prompt for write worker
├── dist/                 # Compiled JavaScript
├── package.json
└── tsconfig.json
```

### Key Components

#### 1. **MCP Server (index.ts)**
- Defines `read_files` and `write_files` tools
- Validates incoming contracts
- Delegates execution to `runWorker()`

#### 2. **Executor (executor.ts)**
- `spawnClaudeCodeWorker()` - Creates Claude Code subprocess
- Passes appropriate tools (Read/Write)
- Injects system prompt from .txt files
- Captures and returns output

#### 3. **System Prompts**
- **reader.txt** - Guides Claude on reading files accurately
- **writer.txt** - Guides Claude on making precise modifications

## Execution Flow

### Step 1: Request Arrives
```json
{
  "tool": "write_files",
  "arguments": {
    "target_files": ["/path/file.py"],
    "instructions": "Add function foo()",
    "constraints": ["Do not refactor"]
  }
}
```

### Step 2: MCP Validates
- Checks target_files are valid paths
- Verifies instructions are not empty
- Validates constraints format

### Step 3: Executor Spawns Worker
```bash
claude code \
  --model claude-haiku-4-5-20251001 \
  --permission-mode auto \
  --tools "Write" \
  --system-prompt "You are a code modification worker..." \
  < "Apply modifications to /path/file.py: Add function foo()"
```

### Step 4: Claude Code Worker Acts
- Reads system prompt → understands its role
- Receives user message → understands the task
- Uses Write tool → modifies the file
- Returns JSON → success/failure summary

### Step 5: MCP Returns Result
```json
{
  "STATUS": "SUCCESS",
  "OPERATION": "write",
  "WORKER_OUTPUT": "{ \"STATUS\": \"SUCCESS\", \"CHANGES\": [...] }",
  "FILES_PROCESSED": 1
}
```

## Why This Architecture

✅ **Separation of Concerns**
- MCP handles coordination
- Claude Code handles execution
- Each tool focuses on its strength

✅ **Permission Control**
- Each worker runs with specific tools only
- Read workers only get Read tool
- Write workers only get Write tool

✅ **Scalability**
- Workers are ephemeral
- No persistent state needed
- Easy to add new operation types

✅ **Reliability**
- If a worker crashes, MCP survives
- Timeouts prevent hanging
- Clear error propagation

✅ **Flexibility**
- System prompts guide worker behavior
- Easy to refine instructions
- Multiple models possible (currently Haiku)

## The Prompts

### reader.txt
- Instructs worker to read all target_files
- Extract complete content
- Return structured JSON
- Handle errors gracefully

### writer.txt
- Instructs worker to understand instructions
- Apply precise modifications only
- Respect constraints
- Report changes made

## System Prompt Injection

The executor reads the .txt files at execution time and passes them as system prompts:

```typescript
const prompt = loadPrompt("writer"); // Loads content from writers.txt
const systemPrompt = prompt
  .replace(/"/g, '\\"')   // Escape quotes
  .replace(/\n/g, "\\n"); // Escape newlines

// Injected into claude code command
`--system-prompt "${systemPrompt}"`
```

## Error Handling

All errors are caught and returned as JSON:

```json
{
  "STATUS": "FAILURE",
  "OPERATION": "write",
  "ERROR": "Claude Code worker failed: File not found",
  "FILES_PROCESSED": 0
}
```

## Testing the Architecture

To verify the MCP workers tool works:

1. Restart the MCP server (loads new executor)
2. Call write_files with test file
3. Verify file was modified on disk
4. Check MCP returned SUCCESS status

## Files Changed

- ✅ `src/executor.ts` - Spawns Claude Code workers
- ✅ `dist/executor.js` - Compiled output
- ✅ All TypeScript compiled successfully

Next: Restart MCP server to activate the new architecture.
