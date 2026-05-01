import { Contract } from "./contracts.js";
import path from "path";

const PROTECTED_PATHS = ["/.claude", "/etc", "/sys", "/proc", "/root"];

function isProtectedPath(filePath: string): boolean {
  const normalized = path.normalize(filePath);
  const absolute = path.isAbsolute(normalized)
    ? normalized
    : path.resolve(normalized);

  return PROTECTED_PATHS.some(
    (p) => absolute.startsWith(p) || absolute.includes("/.claude/")
  );
}

export function validateContract(input: any): asserts input is Contract {
  if (!input || typeof input !== "object") {
    throw new Error("INVALID_CONTRACT");
  }

  if (typeof input.task !== "string" || !input.task.trim()) {
    throw new Error("MISSING_TASK");
  }

  if (input.task.length > 150) {
    throw new Error("TASK_TOO_LONG: max 150 characters");
  }

  if (!Array.isArray(input.context_needed) || input.context_needed.length === 0) {
    throw new Error("EMPTY_CONTEXT_NEEDED");
  }

  for (const file of input.context_needed) {
    if (typeof file !== "string") {
      throw new Error("INVALID_CONTEXT_FILE");
    }
    if (isProtectedPath(file)) {
      throw new Error(`BLOCKED_PATH: ${file}`);
    }
  }

  if (typeof input.expected_output !== "string" || !input.expected_output.trim()) {
    throw new Error("MISSING_EXPECTED_OUTPUT");
  }

  if (typeof input.success_criteria !== "string" || !input.success_criteria.trim()) {
    throw new Error("MISSING_SUCCESS_CRITERIA");
  }

  if (input.constraints !== undefined && !Array.isArray(input.constraints)) {
    throw new Error("CONSTRAINTS_MUST_BE_ARRAY");
  }
}