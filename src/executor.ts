import fs from "fs";
import os from "os";
import path from "path";
import { fileURLToPath } from "url";
import { spawn } from "child_process";
import { Contract } from "./contracts.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const LOGS_DIR = path.join(__dirname, "../logs");

function ensureLogsDir() {
  if (!fs.existsSync(LOGS_DIR)) {
    fs.mkdirSync(LOGS_DIR, { recursive: true });
  }
}

function spawnAsync(cmd: string, args: string[], input: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { shell: "/bin/bash", timeout: 240000 });
    let stdout = "";
    let stderr = "";

    child.stdout?.on("data", (data) => {
      stdout += data.toString();
    });

    child.stderr?.on("data", (data) => {
      stderr += data.toString();
    });

    child.on("error", (err) => {
      reject(err);
    });

    child.on("close", (code) => {
      if (code === 0) {
        resolve(stdout);
      } else {
        const err = new Error(`Process exited with code ${code}`);
        (err as any).stderr = stderr;
        (err as any).stdout = stdout;
        reject(err);
      }
    });

    child.stdin?.write(input);
    child.stdin?.end();
  });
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

export async function runWorker(contract: Contract): Promise<string> {
  const tmpDir = os.tmpdir();
  const promptTmpPath = path.join(tmpDir, `worker-prompt-${Date.now()}.txt`);
  const taskId = Date.now().toString().slice(-6);

  const contextFiles = contract.context_needed.join(", ");
  process.stderr.write(`[WORKER ${taskId}] context: [${contextFiles}]\n`);

  try {
    const promptPath = path.join(__dirname, "../src/prompts", "worker.txt");
    const systemPrompt = fs.readFileSync(promptPath, "utf-8");

    fs.writeFileSync(promptTmpPath, systemPrompt, "utf-8");


    const userMessage = buildTaskPacket(contract);

    const args = [
      "--model", "claude-haiku-4-5-20251001",
      "--dangerously-skip-permissions",
      `--append-system-prompt`, `$(cat '${promptTmpPath}')`,
      "--output-format", "json",
      "-p",
    ];

    const rawResult = await spawnAsync("claude", args, userMessage);

    let workerOutput: string;
    try {
      const parsed = JSON.parse(rawResult);
      workerOutput = parsed.result ?? parsed.content?.[0]?.text ?? rawResult;
    } catch {
      workerOutput = rawResult;
    }

    const successMsg = `SUCCESS — output: ${workerOutput.slice(0, 200)}`;
    process.stderr.write(`[WORKER ${taskId}] ${successMsg}\n`);
    logError(taskId, successMsg);

    return JSON.stringify(
      {
        STATUS: "SUCCESS",
        TASK_ID: taskId,
        WORKER_OUTPUT: workerOutput,
      },
      null,
      2
    );
  } catch (err: any) {
    process.stderr.write(`[WORKER ${taskId}] FAILED — ${err.message}\n`);
    logError(taskId, `FAILED — ${err.message}`);
    if (err.stderr) {
      process.stderr.write(`[WORKER ${taskId}] stderr: ${err.stderr}\n`);
      logError(taskId, `stderr: ${err.stderr}`);
    }
    if (err.stdout) {
      process.stderr.write(`[WORKER ${taskId}] stdout: ${err.stdout}\n`);
      logError(taskId, `stdout: ${err.stdout}`);
    }

    return JSON.stringify(
      {
        STATUS: "FAILURE",
        TASK_ID: taskId,
        ERROR: err.message,
        STDERR: err.stderr ?? "",
        STDOUT: err.stdout ?? "",
      },
      null,
      2
    );
  } finally {
    try { fs.unlinkSync(promptTmpPath); } catch {}
  }
}