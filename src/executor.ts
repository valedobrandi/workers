import fs from "fs";
import os from "os";
import path from "path";
import { fileURLToPath } from "url";
import { execSync } from "child_process";
import { Contract } from "./contracts.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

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

export function runWorker(contract: Contract): string {
  const tmpDir = os.tmpdir();
  const promptTmpPath = path.join(tmpDir, `worker-prompt-${Date.now()}.txt`);
  const taskId = Date.now().toString().slice(-6);

  try {
    const promptPath = path.join(__dirname, "../src/prompts", "worker.txt");
    const systemPrompt = fs.readFileSync(promptPath, "utf-8");

    fs.writeFileSync(promptTmpPath, systemPrompt, "utf-8");


    const userMessage = buildTaskPacket(contract);

    const cmd = [
      "claude",
      "--model claude-haiku-4-5-20251001",
      "--dangerously-skip-permissions",
      `--append-system-prompt "$(cat '${promptTmpPath}')"`,
      "--output-format json",
      "-p",
    ].join(" ");

    const rawResult = execSync(cmd, {
      input: userMessage,
      encoding: "utf-8",
      timeout: 240000,
      shell: "/bin/bash",
    });

    let workerOutput: string;
    try {
      const parsed = JSON.parse(rawResult);
      workerOutput = parsed.result ?? parsed.content?.[0]?.text ?? rawResult;
    } catch {
      workerOutput = rawResult;
    }

    process.stderr.write(`[WORKER ${taskId}] SUCCESS — output: ${workerOutput.slice(0, 200)}\n`);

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
    if (err.stderr) {
      process.stderr.write(`[WORKER ${taskId}] stderr: ${err.stderr}\n`);
    }
    if (err.stdout) {
      process.stderr.write(`[WORKER ${taskId}] stdout: ${err.stdout}\n`);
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