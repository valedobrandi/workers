#!/usr/bin/env node

// Load .env FIRST — before any other import that might read process.env
import { loadDotEnv } from "./env-loader.js";
loadDotEnv();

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

server.registerCapabilities({
  tools: {},
});

const tools: Tool[] = [
  {
    name: "software-engineering",
    description: `Delegate ONE atomic task to a Junior Engineer agent.

The Junior Engineer has full tool access. It reads what it needs,
acts, and calls deliver_report when done — returning structured facts,
never raw stdout.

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
          description:
            "Exact absolute file paths the junior engineer needs access to. Never empty for file tasks.",
          minItems: 1,
        },
        expected_output: {
          type: "string",
          description:
            "What the junior engineer must return. Facts, not content. " +
            "e.g. 'Confirm split succeeded and list new function names'",
        },
        success_criteria: {
          type: "string",
          description: "How you will know this task is complete.",
        },
        constraints: {
          type: "array",
          items: { type: "string" },
          description: "Hard constraints the junior engineer must respect.",
        },
      },
    },
  },
];

server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools }));

server.setRequestHandler(CallToolRequestSchema, async (request) => {
  const { name, arguments: args = {} } = request.params;
  const argsObj = args as Record<string, unknown>;

  const start = Date.now();
  process.stderr.write(
    `[MCP] ${name} START — task: ${JSON.stringify(argsObj.task)}\n`,
  );

  try {
    if (name === "software-engineering") {
      const contract = {
        task: argsObj.task,
        context_needed: argsObj.context_needed,
        expected_output: argsObj.expected_output,
        success_criteria: argsObj.success_criteria,
        constraints: argsObj.constraints,
      };

      validateContract(contract);

      const result = await runWorker(contract);

      const duration = Date.now() - start;
      process.stderr.write(`[MCP] ${name} DONE — ${duration}ms\n`);

      return {
        content: [{ type: "text", text: result }],
      };
    }

    throw new Error(`Unknown tool: ${name}`);
  } catch (err: any) {
    const duration = Date.now() - start;
    process.stderr.write(
      `[MCP] ${name} ERROR — ${duration}ms — ${err.message}\n`,
    );
    return {
      content: [
        {
          type: "text",
          text: JSON.stringify({ STATUS: "FAILURE", ERROR: err.message }, null, 2),
        },
      ],
      isError: true,
    };
  }
});

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error("Orchestrator Online: Workers Active");
}

main().catch((err) => {
  console.error("Server error:", err);
  process.exit(1);
});