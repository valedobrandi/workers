/**
 * Ephemeral Callback MCP Server
 *
 * One instance is spawned per worker job. It:
 *   1. Listens on a random available port
 *   2. Exposes a single MCP tool: deliver_report
 *   3. When the worker calls deliver_report, resolves the job Promise
 *   4. Shuts itself down immediately after delivery
 *
 * The worker subprocess receives CALLBACK_MCP_URL in its environment so it
 * can connect and call deliver_report when its task is complete.
 *
 * Transport: HTTP + SSE (MCP Streamable HTTP transport)
 * The worker sees exactly one tool. It cannot reach the main orchestrator MCP.
 */

import http from "http";
import { randomUUID } from "crypto";
import { DeliveryReport } from "./contracts.js";

// Minimal JSON-RPC / MCP over HTTP implementation.
// We don't pull in the full SDK server here to keep this tiny and dependency-free.
// The worker's MCP client will POST JSON-RPC requests to /mcp.

interface JsonRpcRequest {
  jsonrpc: "2.0";
  id: string | number | null;
  method: string;
  params?: unknown;
}

interface JsonRpcResponse {
  jsonrpc: "2.0";
  id: string | number | null;
  result?: unknown;
  error?: { code: number; message: string };
}

function reply(res: http.ServerResponse, body: JsonRpcResponse) {
  const json = JSON.stringify(body);
  res.writeHead(200, {
    "Content-Type": "application/json",
    "Content-Length": Buffer.byteLength(json),
  });
  res.end(json);
}

function errorReply(
  res: http.ServerResponse,
  id: string | number | null,
  code: number,
  message: string,
) {
  reply(res, { jsonrpc: "2.0", id, error: { code, message } });
}

const DELIVER_REPORT_TOOL = {
  name: "deliver_report",
  description:
    "Call this once your task is fully complete. " +
    "Provide a structured summary of what you did and what you found. " +
    "This is the ONLY way to return your result — do not write to stdout.",
  inputSchema: {
    type: "object",
    required: ["success", "summary"],
    properties: {
      success: {
        type: "boolean",
        description: "Whether the task was completed successfully.",
      },
      summary: {
        type: "string",
        description: "A concise summary of what was done and the outcome.",
      },
      findings: {
        type: "array",
        items: { type: "string" },
        description: "Key facts, results, or observations discovered during the task.",
      },
      artifacts: {
        type: "array",
        items: { type: "string" },
        description: "File paths that were created or modified.",
      },
      error: {
        type: "string",
        description: "If success=false, describe what went wrong.",
      },
    },
  },
};

export interface CallbackServer {
  /** Full URL the worker should set as its MCP server, e.g. http://127.0.0.1:PORT/mcp */
  url: string;
  /** Resolves with the DeliveryReport once the worker calls deliver_report */
  waitForDelivery: () => Promise<DeliveryReport>;
  /** Force-close the server (used on timeout / process exit) */
  close: () => void;
}

/**
 * Starts an ephemeral HTTP MCP callback server on a random port.
 * Returns immediately with the server URL and a promise that resolves
 * when the worker delivers its report.
 */
export function createCallbackServer(timeoutMs: number): CallbackServer {
  let resolveDelivery!: (report: DeliveryReport) => void;
  let rejectDelivery!: (err: Error) => void;

  const deliveryPromise = new Promise<DeliveryReport>((res, rej) => {
    resolveDelivery = res;
    rejectDelivery = rej;
  });

  const server = http.createServer((req, res) => {
    // Health check
    if (req.method === "GET" && req.url === "/health") {
      res.writeHead(200);
      res.end("ok");
      return;
    }

    if (req.method !== "POST" || req.url !== "/mcp") {
      res.writeHead(404);
      res.end();
      return;
    }

    let body = "";
    req.on("data", (chunk) => (body += chunk));
    req.on("end", () => {
      let rpc: JsonRpcRequest;
      try {
        rpc = JSON.parse(body);
      } catch {
        errorReply(res, null, -32700, "Parse error");
        return;
      }

      handleRequest(rpc, res);
    });
  });

  function handleRequest(rpc: JsonRpcRequest, res: http.ServerResponse) {
    const { method, id, params } = rpc;

    // MCP initialize handshake
    if (method === "initialize") {
      reply(res, {
        jsonrpc: "2.0",
        id,
        result: {
          protocolVersion: "2024-11-05",
          capabilities: { tools: {} },
          serverInfo: { name: "callback", version: "1.0.0" },
        },
      });
      return;
    }

    // MCP initialized notification (no response needed)
    if (method === "notifications/initialized") {
      res.writeHead(204);
      res.end();
      return;
    }

    // List tools
    if (method === "tools/list") {
      reply(res, {
        jsonrpc: "2.0",
        id,
        result: { tools: [DELIVER_REPORT_TOOL] },
      });
      return;
    }

    // Tool call
    if (method === "tools/call") {
      const p = params as { name?: string; arguments?: unknown };

      if (p?.name !== "deliver_report") {
        errorReply(res, id, -32601, `Unknown tool: ${p?.name}`);
        return;
      }

      const args = p.arguments as DeliveryReport;

      if (typeof args?.success !== "boolean" || typeof args?.summary !== "string") {
        errorReply(res, id, -32602, "deliver_report requires success (bool) and summary (string)");
        return;
      }

      // Acknowledge the tool call to the worker
      reply(res, {
        jsonrpc: "2.0",
        id,
        result: {
          content: [{ type: "text", text: "Report received. Task complete." }],
        },
      });

      // Resolve the waiting Promise and shut down
      resolveDelivery(args);
      setImmediate(() => server.close());
      return;
    }

    errorReply(res, id, -32601, `Method not found: ${method}`);
  }

  // Listen on a random OS-assigned port
  server.listen(0);

  const address = server.address() as { port: number };
  const url = `http://127.0.0.1:${address.port}/mcp`;

  // Timeout guard — reject if worker never calls deliver_report
  const timer = setTimeout(() => {
    rejectDelivery(new Error(`Callback server timed out after ${timeoutMs}ms — worker never delivered`));
    server.close();
  }, timeoutMs);

  // Don't let the timer keep the process alive
  timer.unref();

  return {
    url,
    waitForDelivery: () => deliveryPromise,
    close: () => {
      clearTimeout(timer);
      server.close();
    },
  };
}