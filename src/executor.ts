import { spawn, ChildProcess } from "child_process";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { Contract } from "./contracts.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const LOGS_DIR = path.join(__dirname, "../logs");
const SYSTEM_PROMPT = fs.readFileSync(path.join(__dirname, "../src/prompts", "worker.txt"), "utf-8");

type ProviderName = "claude" | "copilot";

interface WorkerExecutionResult {
  provider: ProviderName;
  output: string;
}

interface ProviderConfig {
  name: ProviderName;
  command: string;
  args: string[];
  env: Record<string, string>;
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
    const logFile = path.join(LOGS_DIR, "errors.log");
    fs.appendFileSync(logFile, logEntry, "utf-8");
  } catch (err) {
    process.stderr.write(`[LOG ERROR] Failed to write to logs/errors.log: ${err instanceof Error ? err.message : String(err)}\n`);
  }
}

class ResidentWorker {
  public isBusy = false;
  private lastUsed = 0;
  public readonly providerName: ProviderName;

  constructor(
    public readonly id: number,
    private readonly config: ProviderConfig,
    private readonly cooldownMs: number,
  ) {
    this.providerName = config.name;
  }

  public isReady(): boolean {
    return !this.isBusy && Date.now() - this.lastUsed >= this.cooldownMs;
  }

  async run(contract: Contract): Promise<WorkerExecutionResult> {
    this.isBusy = true;
    const taskId = Date.now().toString().slice(-6);

    try {
      process.stderr.write(`[WORKER ${this.config.name}:${this.id} ${taskId}] START\n`);
      logTaskEvent(taskId, `START - context: [${contract.context_needed.join(", ")}]`);

      const prompt = this.buildPrompt(contract);
      const output = await this.executeCommand(prompt);

      await this.sendClear();

      const outputSnippet = output.substring(0, 200);
      process.stderr.write(`[WORKER ${this.config.name}:${this.id} ${taskId}] SUCCESS\n`);
      logTaskEvent(taskId, `SUCCESS - output: ${outputSnippet}`);

      return { provider: this.config.name, output };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      process.stderr.write(`[WORKER ${this.config.name}:${this.id} ${taskId}] FAILED — ${message}\n`);
      logTaskEvent(taskId, `FAILED - ${message}`);
      throw err;
    } finally {
      this.lastUsed = Date.now();
      this.isBusy = false;
    }
  }

  private buildPrompt(contract: Contract): string {
    const constraints = (contract.constraints ?? []).join("\n");
    return [
      SYSTEM_PROMPT,
      `\n\nTASK: ${contract.task}`,
      `CONTEXT NEEDED: ${contract.context_needed.join(", ")}`,
      `SUCCESS CRITERIA: ${contract.success_criteria}`,
      constraints ? `CONSTRAINTS:\n${constraints}` : "",
      `EXPECTED OUTPUT: ${contract.expected_output}`,
    ]
      .filter(Boolean)
      .join("\n\n");
  }

  private executeCommand(prompt: string): Promise<string> {
    return new Promise((resolve, reject) => {
      const child = spawn(this.config.command, [...this.config.args, prompt], {
        timeout: 240000,
      });

      let stdout = "";
      let stderr = "";

      child.stdout?.on("data", (data) => {
        stdout += data.toString();
      });

      child.stderr?.on("data", (data) => {
        stderr += data.toString();
      });

      child.on("error", (err) => {
        reject(new WorkerExecutionError(err.message, this.config.name, stdout, stderr));
      });

      child.on("close", (code) => {
        if (code === 0) {
          resolve(this.parseOutput(stdout));
        } else {
          reject(
            new WorkerExecutionError(
              `Process exited with code ${code}`,
              this.config.name,
              stdout,
              stderr,
            ),
          );
        }
      });
    });
  }

  private async sendClear(): Promise<void> {
    process.stderr.write(`[WORKER ${this.config.name}:${this.id}] Context cleared\n`);
  }

  private parseOutput(raw: string): string {
    try {
      const parsed = JSON.parse(raw);
      return parsed.result ?? parsed.content?.[0]?.text ?? raw;
    } catch {
      return raw;
    }
  }
}

class WorkerPool {
  private workers: ResidentWorker[] = [];
  private queue: Array<{ contract: Contract; resolve: (value: string) => void; reject: (err: unknown) => void }> = [];
  private providerBlockedUntil: Record<ProviderName, number> = { claude: 0, copilot: 0 };

  constructor(size: number, cooldownMs: number) {
    const openrouterApiKey = process.env.OPENROUTER_API_KEY;
    if (!openrouterApiKey) {
      throw new Error(
        "OPENROUTER_API_KEY environment variable is not set. Please set it before starting the worker pool.",
      );
    }

    for (let i = 0; i < size; i++) {
      const isClaude = i % 2 === 0;

      const openrouterEnv = {
        OPENROUTER_API_KEY: openrouterApiKey,
      };

      const config: ProviderConfig = isClaude
        ? {
          name: "claude",
          command: "claude",
          args: ["--model", "claude-haiku-4-5-20251001", "--dangerously-skip-permissions", "--output-format", "json", "-p"],
          env: {
            ...openrouterEnv,
            ANTHROPIC_BASE_URL: "https://openrouter.ai/api",
            ANTHROPIC_API_KEY: openrouterApiKey,
          },
        }
        : {
          name: "copilot",
          command: "copilot",
          args: ["--allow-all", "--output-format", "text", "-p"],
          env: {
            ...openrouterEnv,
            COPILOT_PROVIDER_BASE_URL: "https://openrouter.ai/api/v1",
            COPILOT_PROVIDER_API_KEY: openrouterApiKey,
            COPILOT_MODEL: "claude-haiku-4-5-20251001",
          },
        };

      setTimeout(() => {
        this.workers.push(new ResidentWorker(i, config, cooldownMs));
        process.stderr.write(
          `[POOL] Worker ${i} (${config.name}) initialized with OpenRouter (DeepSeek V3.2)\n`,
        );
      }, i * 500);
    }

    this.startQueueProcessor();
  }

  async enqueue(contract: Contract): Promise<string> {
    return new Promise((resolve, reject) => {
      this.queue.push({ contract, resolve, reject });
      process.stderr.write(`[POOL] Task queued. Queue depth: ${this.queue.length}\n`);
    });
  }

  private startQueueProcessor() {
    setInterval(async () => {
      if (this.queue.length === 0) return;

      const worker = this.workers.find((w) => w.isReady() && !this.isProviderBlocked(w.providerName));

      if (worker) {
        const { contract, resolve, reject } = this.queue.shift()!;

        worker
          .run(contract)
          .then((result) => {
            const response = JSON.stringify(
              {
                STATUS: "SUCCESS",
                PROVIDER: result.provider,
                WORKER_OUTPUT: result.output,
              },
              null,
              2,
            );
            resolve(response);
          })
          .catch((err) => {
            if (isQuotaError(err)) {
              const provider = err instanceof WorkerExecutionError ? err.provider : "unknown";
              process.stderr.write(
                `[POOL] Quota error from ${provider}; engaging 5-minute backoff\n`,
              );
              this.providerBlockedUntil[provider as ProviderName] = Date.now() + 300000;
            }

            const response = JSON.stringify(
              {
                STATUS: "FAILURE",
                PROVIDER: err instanceof WorkerExecutionError ? err.provider : "unknown",
                ERROR: err instanceof Error ? err.message : String(err),
                STDERR: err instanceof WorkerExecutionError ? err.stderr : "",
                STDOUT: err instanceof WorkerExecutionError ? err.stdout : "",
              },
              null,
              2,
            );
            resolve(response);
          });
      }
    }, 100);
  }

  private isProviderBlocked(provider: ProviderName): boolean {
    return Date.now() < this.providerBlockedUntil[provider];
  }
}

function isQuotaError(error: unknown): boolean {
  if (!(error instanceof WorkerExecutionError)) {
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

const DEFAULT_COOLDOWN_MS = 3000;
const pool = new WorkerPool(6, DEFAULT_COOLDOWN_MS);

export async function runWorker(contract: Contract): Promise<string> {
  return pool.enqueue(contract);
}
