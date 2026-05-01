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

const tools: Tool[] = [
  {
    name: "junior-engineer-worker",
    description: `Delegate ONE atomic task to a Junior Engineer agent.

The Junior Engineer is haiku model with full toolscmd access. It reads what it needs,
acts, and returns synthesised facts — never raw content.

YOU provide: what to achieve and where.
JUNIOR decides: whether to read first, what to change, how to verify.

One call = one concern. If you need two things done, make two calls.
Never describe the solution — describe the goal.`,

    inputSchema: {
      type: "object" as const,
      required: ["task", "context_needed", "expected_output", "success_criteria"],
      properties: {
        task: {
          type: "string",
          description: "One sentence: what outcome do you need. Not how to achieve it.",
          maxLength: 150,
        },
        context_needed: {
          type: "array",
          items: { type: "string" },
          description: "Exact file paths or data the junior engineer needs access to. No patterns.",
          minItems: 1,
        },
        expected_output: {
          type: "string",
          description:
            "What the junior engineer must return. Facts, not content. e.g. 'Confirm split succeeded and list new function names'",
        },
        success_criteria: {
          type: "string",
          description: "How you will know this task is complete.",
        },
        constraints: {
          type: "array",
          items: { type: "string" },
          description: "Hard constraints the junior engineer must respect",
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

  const start = Date.now();
  process.stderr.write(`[MCP] ${name} START — task: ${JSON.stringify(argsObj.task)}\n`);

  try {
    if (name === "junior-engineer-worker") {
      const task = argsObj.task as string;
      const contextNeeded = argsObj.context_needed as string[];
      const expectedOutput = argsObj.expected_output as string;
      const successCriteria = argsObj.success_criteria as string;
      const constraints = argsObj.constraints as string[] | undefined;

      validateContract({
        task,
        context_needed: contextNeeded,
        expected_output: expectedOutput,
        success_criteria: successCriteria,
        constraints,
      });

      const result = await runWorker({
        task,
        context_needed: contextNeeded,
        expected_output: expectedOutput,
        success_criteria: successCriteria,
        constraints,
      });

      const duration = Date.now() - start;
      process.stderr.write(`[MCP] ${name} DONE — ${duration}ms — ${result.slice(0, 100)}\n`);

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
    const duration = Date.now() - start;
    process.stderr.write(`[MCP] ${name} ERROR — ${duration}ms — ${err.message}\n`);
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