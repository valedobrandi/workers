import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { execSync } from "child_process";
import { Contract, WriteContract, ReadContract } from "./contracts.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function buildTaskPacket(contract: Contract): string {
  const skill = contract.skill ?? (contract.operation === "read" ? "Analysis" : "Refactoring");
  const constraints = (contract.constraints ?? []).join("\n");

  if (contract.operation === "write") {
    const c = contract as WriteContract;
    return [
      `TASK-${c.task_id}`,
      `GOAL: ${c.goal}`,
      `CONTEXT NEEDED: ${c.target_files.join(", ")}`,
      `INSTRUCTIONS:\n${c.instructions}`,
      `SKILL: ${skill}`,
      constraints ? `CONSTRAINTS:\n${constraints}` : "",
      `EXPECTED OUTPUT: ${c.expected_output}`,
    ]
      .filter(Boolean)
      .join("\n\n");
  } else {
    const c = contract as ReadContract;
    return [
      `TASK-${c.task_id}`,
      `GOAL: ${c.goal}`,
      `CONTEXT NEEDED: ${c.target_files.join(", ")}`,
      `SKILL: ${skill}`,
      constraints ? `CONSTRAINTS:\n${constraints}` : "",
      `EXPECTED OUTPUT: ${c.expected_output}`,
    ]
      .filter(Boolean)
      .join("\n\n");
  }
}

export function runWorker(contract: Contract): string {
  try {
    const promptFile = contract.operation === "write" ? "writer.txt" : "reader.txt";
    const promptPath = path.join(__dirname, "prompts", promptFile);
    const systemPrompt = fs.readFileSync(promptPath, "utf-8");

    // Tools scoped strictly per worker role
    const tools = contract.operation === "write"
      ? "Write,Edit,MultiEdit"
      : "Read,Grep,Glob";

    const userMessage = buildTaskPacket(contract);

    const cmd = [
      "claude",
      "--model claude-haiku-4-5-20251001",
      "--permission-mode auto",
      `--tools "${tools}"`,
      `--append-system-prompt "${systemPrompt.replace(/"/g, '\\"').replace(/\n/g, "\\n")}"`,
    ].join(" ");

    const result = execSync(cmd, {
      input: userMessage,
      encoding: "utf-8",
      timeout: 240000,
    });

    return JSON.stringify(
      {
        STATUS: "SUCCESS",
        TASK_ID: contract.task_id,
        OPERATION: contract.operation,
        WORKER_OUTPUT: result,
      },
      null,
      2
    );
  } catch (err: any) {
    return JSON.stringify(
      {
        STATUS: "FAILURE",
        TASK_ID: contract.task_id,
        ERROR: err.message,
      },
      null,
      2
    );
  }
}