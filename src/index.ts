#!/usr/bin/env node

import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import {
  ListToolsRequestSchema,
  CallToolRequestSchema,
  Tool,
} from "@modelcontextprotocol/sdk/types.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { validateContract } from "./validators.js";
import { runWorker } from "./executor.js";

const server = new Server({
  name: "workers",
  version: "1.0.0",
});

// Register tools capability before setting handlers
server.registerCapabilities({
  tools: {},
});

// Define tools with full schemas and descriptions
const tools: Tool[] = [
  {
    name: "read_files",
    description: `Read and extract information from files. Use this FIRST to understand code structure and content before making changes.

WORKFLOW:
1. Always read files first to understand context
2. Identify structure, dependencies, imports
3. Plan modifications based on actual content
4. Report findings before proceeding to write

RULES:
- Read complete file contents
- Cannot modify anything
- Report actual file structure and content
- Use findings to inform write operations`,

    inputSchema: {
      type: "object" as const,
      required: ["task_id", "goal", "target_files", "expected_output"],
      properties: {
        task_id: {
          type: "string",
          description: "Unique task identifier e.g. TASK-001",
        },
        goal: {
          type: "string",
          description: "One sentence — what outcome the Brain needs",
        },
        target_files: {
          type: "array",
          items: { type: "string" },
          description:
            "Exact absolute file paths to read. Must be concrete paths, not patterns.",
          minItems: 1,
        },
        expected_output: {
          type: "string",
          description:
            "Exact form of synthesised answer — facts about the files, never raw content",
        },
        skill: {
          type: "string",
          enum: ["Debugging", "TDD", "Refactoring", "Documentation", "Migration", "Analysis"],
          description: "Worker specialisation — defaults to Analysis",
        },
        constraints: {
          type: "array",
          items: { type: "string" },
          description: "Hard boundaries the Worker must respect",
        },
      },
    },
  },
  {
    name: "write_files",
    description: `Apply precise code modifications. Use ONLY after reading files and understanding context.

WORKFLOW:
1. Read files first (use read_files tool)
2. Understand current implementation
3. Write exact, minimal changes only
4. Stay within scope of instructions
5. Respect all constraints

RULES:
- Only modify target_files listed
- Follow instructions exactly
- Apply constraints strictly
- Fail if instructions ambiguous
- No scope expansion
- Report exactly what changed

CONSTRAINTS ENFORCEMENT:
- Do not add features beyond instructions
- Do not refactor code not mentioned
- Do not optimize unless instructed
- Do not change unrelated code
- Do not add error handling unless specified`,

    inputSchema: {
      type: "object" as const,
      required: ["target_files", "instructions", "task_id", "goal", "expected_output"],
      properties: {
        target_files: {
          type: "array",
          items: { type: "string" },
          description:
            "Exact absolute paths of files to modify. Must exist and be in scope.",
          minItems: 1,
        },
        instructions: {
          type: "string",
          description:
            "Explicit modification description. Must be specific and unambiguous. Examples: 'Add function X', 'Change line Y from A to B', 'Import Z from module'",
          minLength: 10,
        },
        task_id: {
          type: "string",
          description: "Unique identifier for this task",
        },
        goal: {
          type: "string",
          description: "The high-level objective of this modification",
        },
        expected_output: {
          type: "string",
          description: "Description of what the successful result should look like",
        },
        constraints: {
          type: "array",
          items: { type: "string" },
          description:
            "Rules and boundaries. Examples: 'Do not add dependencies', 'Keep file under 100 lines', 'Use TypeScript types'",
        },
      },
    },
  },
];

// Handle ListTools request
server.setRequestHandler(ListToolsRequestSchema, async () => ({
  tools,
}));

// Handle CallTool request
server.setRequestHandler(CallToolRequestSchema, async (request) => {
  const { name, arguments: args = {} } = request.params;
  const argsObj = args as Record<string, unknown>;

  try {
    if (name === "read_files") {
      const targetFiles = argsObj.target_files as string[];
      const taskId = argsObj.task_id as string;
      const goal = argsObj.goal as string;
      const expectedOutput = argsObj.expected_output as string;

      validateContract({
        operation: "read",
        target_files: targetFiles,
        task_id: taskId,
        goal,
        expected_output: expectedOutput,
      });

      const result = runWorker({
        operation: "read",
        target_files: targetFiles,
        task_id: taskId,
        goal,
        expected_output: expectedOutput,
      });

      return {
        content: [
          {
            type: "text",
            text: result,
          },
        ],
      };
    } else if (name === "write_files") {
      const targetFiles = argsObj.target_files as string[];
      const instructions = argsObj.instructions as string;
      const taskId = argsObj.task_id as string;
      const goal = argsObj.goal as string;
      const expectedOutput = argsObj.expected_output as string;
      const constraints = argsObj.constraints as string[] | undefined;

      validateContract({
        operation: "write",
        target_files: targetFiles,
        instructions,
        task_id: taskId,
        goal,
        expected_output: expectedOutput,
        constraints,
      });

      const result = runWorker({
        operation: "write",
        target_files: targetFiles,
        instructions,
        task_id: taskId,
        goal,
        expected_output: expectedOutput,
        constraints,
      });

      return {
        content: [
          {
            type: "text",
            text: result,
          },
        ],
      };
    }

    throw new Error(`Unknown tool: ${name}`);
  } catch (err: any) {
    return {
      content: [
        {
          type: "text",
          text: JSON.stringify(
            {
              STATUS: "FAILURE",
              ERROR: err.message,
            },
            null,
            2
          ),
        },
      ],
      isError: true,
    };
  }
});

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error("Workers MCP server started");
}

main().catch((err) => {
  console.error("Server error:", err);
  process.exit(1);
});