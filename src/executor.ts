import { spawn } from "child_process";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { Contract } from "./contracts.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const LOGS_DIR = path.join(__dirname, "../../logs");
const SYSTEM_PROMPT = fs.readFileSync(path.join(__dirname, "../../src/prompts", "worker.txt"), "utf-8");

type ProviderName = "claude" | "copilot";

interface WorkerExecutionResult {
  provider: ProviderName;
  output: string;
}

interface ProviderConfig {
  name: ProviderName;
  command: string;
  args: string[];
}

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

class ProviderLane {
  private queue: Promise<void> = Promise.resolve();
  private blockedUntil = 0;

  constructor(
    readonly provider: ProviderConfig,
    private readonly cooldownMs: number,
    private readonly quotaBackoffMs: number,
  ) {}

  run(contract: Contract): Promise<WorkerExecutionResult> {
    const execution = this.queue.then(async () => {
      const waitMs = Math.max(0, this.blockedUntil - Date.now());

      if (waitMs > 0) {
        await delay(waitMs);
      }

      try {
        const output = await runProvider(this.provider, contract);
        return { provider: this.provider.name, output };
      } catch (err) {
        if (isQuotaError(err)) {
          this.blockedUntil = Date.now() + this.quotaBackoffMs;
        }

        throw err;
      } finally {
        await delay(this.cooldownMs);
      }
    });

    this.queue = execution.then(() => undefined, () => undefined);
    return execution;
  }
}

class RoundRobinScheduler {
  private nextIndex = 0;

  constructor(private readonly lanes: ProviderLane[]) {}

  async run(contract: Contract): Promise<WorkerExecutionResult> {
    const primaryLane = this.lanes[this.nextIndex];
    this.nextIndex = (this.nextIndex + 1) % this.lanes.length;

    try {
      return await primaryLane.run(contract);
    } catch (err) {
      if (!isQuotaError(err) || this.lanes.length < 2) {
        throw err;
      }

      const fallbackLane = this.lanes[this.nextIndex];
      this.nextIndex = (this.nextIndex + 1) % this.lanes.length;

      if (fallbackLane === primaryLane) {
        throw err;
      }

      process.stderr.write(
        `[SCHEDULER] ${primaryLane.provider.name} quota blocked; retrying with ${fallbackLane.provider.name}\n`,
      );

      return fallbackLane.run(contract);
    }
  }
}

const DEFAULT_COOLDOWN_MS = normalizeDuration(process.env.WORKER_COOLDOWN_MS, 9000);
const DEFAULT_QUOTA_BACKOFF_MS = normalizeDuration(process.env.WORKER_QUOTA_BACKOFF_MS, 300000);

const scheduler = new RoundRobinScheduler([
  new ProviderLane(
    {
      name: "claude",
      command: "claude",
      args: [
        "--model",
        "claude-haiku-4-5-20251001",
        "--dangerously-skip-permissions",
        "--output-format",
        "json",
        "-p",
      ],
    },
    DEFAULT_COOLDOWN_MS,
    DEFAULT_QUOTA_BACKOFF_MS,
  ),
  new ProviderLane(
    {
      name: "copilot",
      command: "copilot",
      args: ["--allow-all", "--output-format", "text", "-p"],
    },
    DEFAULT_COOLDOWN_MS,
    DEFAULT_QUOTA_BACKOFF_MS,
  ),
]);

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function normalizeDuration(value: string | undefined, fallback: number): number {
  const parsed = Number(value);

  return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
}

function ensureLogsDir() {
  if (!fs.existsSync(LOGS_DIR)) {
    fs.mkdirSync(LOGS_DIR, { recursive: true });
  }
}

function logError(taskId: string, message: string) {
  ensureLogsDir();
  const timestamp = new Date().toISOString();
  const logFile = path.join(LOGS_DIR, "errors.log");
  const logEntry = `[${timestamp}] [TASK-${taskId}] ${message}\n`;

  fs.appendFileSync(logFile, logEntry, "utf-8");
}

function buildTaskPacket(contract: Contract): string {
  const constraints = (contract.constraints ?? []).join("\n");
  const taskId = Date.now().toString().slice(-6);

  return [
    `TASK-${taskId}`,
    `OBJECTIVE: ${contract.task}`,
    `CONTEXT NEEDED: ${contract.context_needed.join(", ")}`,
    `SUCCESS CRITERIA: ${contract.success_criteria}`,
    constraints ? `CONSTRAINTS:\n${constraints}` : "",
    `EXPECTED OUTPUT: ${contract.expected_output}`,
  ]
    .filter(Boolean)
    .join("\n\n");
}

function buildPrompt(contract: Contract): string {
  return [SYSTEM_PROMPT, buildTaskPacket(contract)].join("\n\n");
}

function createTaskId(): string {
  return Date.now().toString().slice(-6);
}

function parseWorkerOutput(raw: string): string {
  try {
    const parsed = JSON.parse(raw);
    return parsed.result ?? parsed.content?.[0]?.text ?? raw;
  } catch {
    return raw;
  }
}

function isWorkerExecutionError(error: unknown): error is WorkerExecutionError {
  return error instanceof WorkerExecutionError;
}

function isQuotaError(error: unknown): boolean {
  if (!isWorkerExecutionError(error)) {
    return false;
  }

  const text = `${error.message}\n${error.stdout}\n${error.stderr}`.toLowerCase();

  return (
    text.includes("429") ||
    text.includes("out of extra usage") ||
    text.includes("rate limit") ||
    text.includes("quota")
  );
}

function spawnAsync(provider: ProviderName, cmd: string, args: string[]): Promise<{ stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { timeout: 240000 });
    let stdout = "";
    let stderr = "";

    child.stdout?.on("data", (data) => {
      stdout += data.toString();
    });

    child.stderr?.on("data", (data) => {
      stderr += data.toString();
    });

    child.on("error", (err) => {
      reject(new WorkerExecutionError(err.message, provider, stdout, stderr));
    });

    child.on("close", (code) => {
      if (code === 0) {
        resolve({ stdout, stderr });
        return;
      }

      reject(new WorkerExecutionError(`Process exited with code ${code}`, provider, stdout, stderr));
    });
  });
}

async function runProvider(provider: ProviderConfig, contract: Contract): Promise<string> {
  const taskId = createTaskId();
  const contextFiles = contract.context_needed.join(", ");

  process.stderr.write(`[WORKER ${provider.name} ${taskId}] context: [${contextFiles}]\n`);

  try {
    const { stdout } = await spawnAsync(provider.name, provider.command, [
      ...provider.args,
      `${buildPrompt(contract)}`,
    ]);

    const workerOutput = parseWorkerOutput(stdout);
    const successMsg = `SUCCESS — output: ${workerOutput.slice(0, 200)}`;

    process.stderr.write(`[WORKER ${provider.name} ${taskId}] ${successMsg}\n`);
    logError(taskId, `${provider.name.toUpperCase()} ${successMsg}`);

    return workerOutput;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);

    process.stderr.write(`[WORKER ${provider.name} ${taskId}] FAILED — ${message}\n`);
    logError(taskId, `${provider.name.toUpperCase()} FAILED — ${message}`);

    if (isWorkerExecutionError(error)) {
      if (error.stderr) {
        process.stderr.write(`[WORKER ${provider.name} ${taskId}] stderr: ${error.stderr}\n`);
        logError(taskId, `${provider.name.toUpperCase()} stderr: ${error.stderr}`);
      }

      if (error.stdout) {
        process.stderr.write(`[WORKER ${provider.name} ${taskId}] stdout: ${error.stdout}\n`);
        logError(taskId, `${provider.name.toUpperCase()} stdout: ${error.stdout}`);
      }
    }

    throw error;
  }
}

function formatSuccess(taskId: string, provider: ProviderName, output: string): string {
  return JSON.stringify(
    {
      STATUS: "SUCCESS",
      TASK_ID: taskId,
      PROVIDER: provider,
      WORKER_OUTPUT: output,
    },
    null,
    2,
  );
}

function formatFailure(taskId: string, error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  const provider = isWorkerExecutionError(error) ? error.provider : "unknown";

  return JSON.stringify(
    {
      STATUS: "FAILURE",
      TASK_ID: taskId,
      PROVIDER: provider,
      ERROR: message,
      STDERR: isWorkerExecutionError(error) ? error.stderr : "",
      STDOUT: isWorkerExecutionError(error) ? error.stdout : "",
    },
    null,
    2,
  );
}

export async function runWorker(contract: Contract): Promise<string> {
  const taskId = createTaskId();

  try {
    const result = await scheduler.run(contract);
    return formatSuccess(taskId, result.provider, result.output);
  } catch (error) {
    if (isQuotaError(error)) {
      process.stderr.write(`[SCHEDULER] quota exhausted; provider backoff engaged\n`);
    }

    return formatFailure(taskId, error);
  }
}