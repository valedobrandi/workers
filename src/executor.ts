import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { execSync } from "child_process";
import os from "os";
import { Contract, WriteContract } from "./contracts.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export function runWorker(contract: Contract): string {
  let tempPromptFile: string | null = null;

  try {
    const promptFile = contract.operation === "write" ? "writer.txt" : "reader.txt";
    const promptPath = path.join(__dirname, "prompts", promptFile);
    const systemPrompt = fs.readFileSync(promptPath, "utf-8");

    const tools = contract.operation === "write" ? "Write" : "Read";
    let userMessage: string;

    if (contract.operation === "write") {
      const writeContract = contract as WriteContract;
      userMessage = `Files: ${JSON.stringify(contract.target_files)}\n\nINSTRUCTIONS:\n${writeContract.instructions}\n\nCONSTRAINTS:\n${(contract.constraints || []).join("\n")}`;
    } else {
      userMessage = `Files: ${JSON.stringify(contract.target_files)}`;
    }

    tempPromptFile = path.join(os.tmpdir(), `prompt-${Date.now()}.txt`);
    fs.writeFileSync(tempPromptFile, systemPrompt, "utf-8");

    const cmd = [
      "claude code",
      "--model claude-haiku-4-5-20251001",
      "--permission-mode auto",
      `--tools "${tools}"`,
      `--system-prompt-file "${tempPromptFile}"`,
    ].join(" ");

    const result = execSync(cmd, {
      input: userMessage,
      encoding: "utf-8",
      timeout: 240000
    });

    return JSON.stringify(
      {
        STATUS: "SUCCESS",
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
        ERROR: err.message,
      },
      null,
      2
    );
  } finally {
    if (tempPromptFile) {
      try {
        fs.unlinkSync(tempPromptFile);
      } catch {}
    }
  }
}