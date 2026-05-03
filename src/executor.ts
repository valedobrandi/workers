/**
 * Executor
 *
 * Manages a pool of resident workers. Each worker:
 *   1. Spins up an ephemeral callback MCP server (random port)
 *   2. Spawns the agent subprocess with CALLBACK_MCP_URL in its env
 *   3. Waits for the subprocess to call deliver_report on that server
 *   4. Returns the structured DeliveryReport as the job result
 *
 * Config loading (including env var substitution) is deferred to first use,
 * not done at construction time. This means the MCP server starts cleanly
 * even if worker credentials (e.g. OPENROUTER_API_KEY) are not yet set —
 * the error surfaces only when a task is actually dispatched.
 */

import { spawn } from "child_process";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { Contract, DeliveryReport } from "./contracts.js";
import { loadModelConfig } from "./config.js";
import { createCallbackServer } from "./callback-server.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const LOGS_DIR = path.join(__dirname, "../logs");

const CHILD_PROCESS_TIMEOUT_MS = parseInt(
  process.env.WORKER_PROCESS_TIMEOUT_MS ?? "240000",
  10,
);
const DEFAULT_COOLDOWN_MS = 3000;

type ProviderName = "claude" | "copilot";

interface ProviderConfig {
  name: ProviderName;
  command: string;
  args: string[];
  env: Record<string, string>;
}

// ---------------------------------------------------------------------------
// Logging
// ---------------------------------------------------------------------------

function ensureLogsDir() {
  if (!fs.existsSync(LOGS_DIR)) {
    fs.mkdirSync(LOGS_DIR, { recursive: true });
  }
}

function logTaskEvent(taskId: string, message: string) {
  try {
    ensureLogsDir();
    const timestamp = new Date().toISOString();
    const logEntry = `[${timestamp}] [TASK-${taskId}] ${message}\n`;
    fs.appendFileSync(path.join(LOGS_DIR, "errors.log"), logEntry, "utf-8");
  } catch (err) {
    process.stderr.write(
      `[LOG ERROR] Failed to write log: ${err instanceof Error ? err.message : String(err)}\n`,
    );
  }
}

// ---------------------------------------------------------------------------
// Errors
// ---------------------------------------------------------------------------

class WorkerExecutionError extends Error {
  constructor(
    message: string,
    readonly provider: ProviderName,
    readonly stdout: string,
    readonly stderr: string,
  ) {
    super(message);
    this.name = "WorkerExecutionError";
  }
}

function isQuotaError(error: unknown): boolean {
  if (!(error instanceof WorkerExecutionError)) return false;
  const text = `${error.message}\n${error.stdout}\n${error.stderr}`.toLowerCase();
  return (
    text.includes("429") ||
    text.includes("out of extra usage") ||
    text.includes("rate limit") ||
    text.includes("quota")
  );
}

// ---------------------------------------------------------------------------
// ResidentWorker
// ---------------------------------------------------------------------------

class ResidentWorker {
  public isBusy = false;
  private lastUsed = 0;

  // Config is loaded lazily on first run — not at construction time.
  // This avoids throwing on missing env vars (e.g. OPENROUTER_API_KEY)
  // during MCP server startup.
  private resolvedConfig: ProviderConfig | null = null;

  constructor(
    public readonly id: number,
    private readonly configName: string,
    private readonly cooldownMs: number,
  ) {}

  public get providerName(): ProviderName {
    // Best-effort before config is loaded — used by pool for backoff tracking.
    // Falls back to "claude" which is harmless if wrong.
    return this.resolvedConfig?.name ?? "claude";
  }

  public isReady(): boolean {
    return !this.isBusy && Date.now() - this.lastUsed >= this.cooldownMs;
  }

  /** Load and cache config. Throws with a clear message if env vars are missing. */
  private getConfig(): ProviderConfig {
    if (!this.resolvedConfig) {
      const modelConfig = loadModelConfig(this.configName);
      this.resolvedConfig = {
        name: modelConfig.provider,
        command: modelConfig.command,
        args: modelConfig.args,
        env: modelConfig.env,
      };
    }
    return this.resolvedConfig;
  }

  /** Invalidate cached config so next run re-resolves env vars. */
  public invalidateConfig() {
    this.resolvedConfig = null;
  }

  async run(contract: Contract): Promise<DeliveryReport> {
    this.isBusy = true;
    const taskId = Date.now().toString().slice(-6);

    // Resolve config now — this is where missing env vars will throw
    let config: ProviderConfig;
    try {
      config = this.getConfig();
    } catch (err) {
      this.isBusy = false;
      throw err;
    }

    // Spin up the ephemeral callback server for this job
    const callbackServer = createCallbackServer(CHILD_PROCESS_TIMEOUT_MS);

    process.stderr.write(
      `[WORKER ${config.name}:${this.id} ${taskId}] START — callback: ${callbackServer.url}\n`,
    );
    logTaskEvent(
      taskId,
      `START — context: [${contract.context_needed.join(", ")}] callback: ${callbackServer.url}`,
    );

    try {
      const prompt = this.buildPrompt(contract, callbackServer.url);

      // Race: subprocess delivers report vs process crash/timeout
      const report = await Promise.race([
        this.spawnAndWait(prompt, callbackServer.url, taskId, config),
        callbackServer.waitForDelivery(),
      ]);

      process.stderr.write(
        `[WORKER ${config.name}:${this.id} ${taskId}] DELIVERED — success=${report.success}\n`,
      );
      logTaskEvent(taskId, `DELIVERED — ${JSON.stringify(report).substring(0, 300)}`);

      return report;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      process.stderr.write(
        `[WORKER ${config.name}:${this.id} ${taskId}] FAILED — ${message}\n`,
      );
      logTaskEvent(taskId, `FAILED — ${message}`);
      throw err;
    } finally {
      callbackServer.close();
      this.lastUsed = Date.now();
      this.isBusy = false;
    }
  }

  private spawnAndWait(
    prompt: string,
    callbackUrl: string,
    taskId: string,
    config: ProviderConfig,
  ): Promise<DeliveryReport> {
    return new Promise((resolve, reject) => {
      const child = spawn(config.command, [...config.args, prompt], {
        timeout: CHILD_PROCESS_TIMEOUT_MS,
        env: {
          ...process.env,
          ...config.env,
          CALLBACK_MCP_URL: callbackUrl,
        },
      });

      let stdout = "";
      let stderr = "";

      child.stdout?.on("data", (d) => (stdout += d.toString()));
      child.stderr?.on("data", (d) => {
        stderr += d.toString();
        process.stderr.write(`[WORKER-STDERR ${taskId}] ${d.toString()}`);
      });

      child.on("error", (err) => {
        reject(
          new WorkerExecutionError(err.message, config.name, stdout, stderr),
        );
      });

      child.on("close", (code) => {
        if (code !== 0) {
          reject(
            new WorkerExecutionError(
              `Process exited with code ${code}`,
              config.name,
              stdout,
              stderr,
            ),
          );
        } else {
          // Process exited 0 without calling deliver_report.
          // The callback server promise wins the race in the normal path.
          resolve({
            success: false,
            summary: "Worker exited without calling deliver_report",
            error: `stdout: ${stdout.substring(0, 500)}`,
          });
        }
      });
    });
  }

  private buildPrompt(contract: Contract, callbackUrl: string): string {
    const constraints = (contract.constraints ?? []).join("\n");
    return [
      `TASK: ${contract.task}`,
      `CONTEXT NEEDED: ${contract.context_needed.join(", ")}`,
      `SUCCESS CRITERIA: ${contract.success_criteria}`,
      constraints ? `CONSTRAINTS:\n${constraints}` : "",
      `EXPECTED OUTPUT: ${contract.expected_output}`,
      ``,
      `IMPORTANT: When your task is complete you MUST call the deliver_report tool`,
      `available at the MCP server: ${callbackUrl}`,
      `That tool is the ONLY way to return your result.`,
    ]
      .filter(Boolean)
      .join("\n\n");
  }
}

// ---------------------------------------------------------------------------
// WorkerPool
// ---------------------------------------------------------------------------

class WorkerPool {
  private workers: ResidentWorker[] = [];
  private queue: Array<{
    contract: Contract;
    resolve: (value: string) => void;
  }> = [];
  private providerBlockedUntil: Record<ProviderName, number> = {
    claude: 0,
    copilot: 0,
  };

  constructor(
    size: number,
    cooldownMs: number,
    private readonly configName: string = "deepseek-openroute",
  ) {
    // Workers are created immediately but configs are NOT loaded yet.
    // No env vars are read at construction time.
    for (let i = 0; i < size; i++) {
      setTimeout(() => {
        this.workers.push(new ResidentWorker(i, configName, cooldownMs));
        process.stderr.write(
          `[POOL] Worker ${i} registered (config: "${configName}") — credentials resolved on first use\n`,
        );
      }, i * 500);
    }

    this.startQueueProcessor();
  }

  async enqueue(contract: Contract): Promise<string> {
    return new Promise((resolve) => {
      this.queue.push({ contract, resolve });
      process.stderr.write(
        `[POOL] Task queued. Queue depth: ${this.queue.length}\n`,
      );
    });
  }

  private startQueueProcessor() {
    setInterval(async () => {
      if (this.queue.length === 0) return;

      const worker = this.workers.find(
        (w) => w.isReady() && !this.isProviderBlocked(w.providerName),
      );
      if (!worker) return;

      const { contract, resolve } = this.queue.shift()!;

      worker
        .run(contract)
        .then((report: DeliveryReport) => {
          resolve(
            JSON.stringify(
              {
                STATUS: report.success ? "SUCCESS" : "FAILURE",
                PROVIDER: worker.providerName,
                SUMMARY: report.summary,
                ...(report.findings?.length ? { FINDINGS: report.findings } : {}),
                ...(report.artifacts?.length ? { ARTIFACTS: report.artifacts } : {}),
                ...(report.error ? { ERROR: report.error } : {}),
              },
              null,
              2,
            ),
          );
        })
        .catch((err: unknown) => {
          if (isQuotaError(err)) {
            process.stderr.write(
              `[POOL] Quota error from ${worker.providerName}; engaging 5-minute backoff\n`,
            );
            this.providerBlockedUntil[worker.providerName] = Date.now() + 300_000;
          }

          resolve(
            JSON.stringify(
              {
                STATUS: "FAILURE",
                PROVIDER: worker.providerName,
                ERROR: err instanceof Error ? err.message : String(err),
                STDERR: err instanceof WorkerExecutionError ? err.stderr : "",
                STDOUT: err instanceof WorkerExecutionError ? err.stdout : "",
              },
              null,
              2,
            ),
          );
        });
    }, 100);
  }

  private isProviderBlocked(provider: ProviderName): boolean {
    return Date.now() < this.providerBlockedUntil[provider];
  }
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

let defaultPool: WorkerPool | null = null;

function getDefaultPool(): WorkerPool {
  if (!defaultPool) {
    defaultPool = new WorkerPool(6, DEFAULT_COOLDOWN_MS);
  }
  return defaultPool;
}

export async function runWorker(contract: Contract): Promise<string> {
  return getDefaultPool().enqueue(contract);
}

export function createWorkerPool(configName: string, size = 1): WorkerPool {
  return new WorkerPool(size, DEFAULT_COOLDOWN_MS, configName);
}