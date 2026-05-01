import { Contract, Skill } from "./contracts.js";
import path from "path";

const PROTECTED_PATHS = ["/.claude", "/etc", "/sys", "/proc", "/root"];

const VALID_SKILLS: Skill[] = [
  "Debugging",
  "TDD",
  "Refactoring",
  "Documentation",
  "Migration",
  "Analysis",
];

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

  if (typeof input.task_id !== "string" || !input.task_id.trim()) {
    throw new Error("MISSING_TASK_ID");
  }

  if (!["read", "write"].includes(input.operation)) {
    throw new Error("INVALID_OPERATION");
  }

  if (typeof input.goal !== "string" || !input.goal.trim()) {
    throw new Error("MISSING_GOAL");
  }

  if (typeof input.expected_output !== "string" || !input.expected_output.trim()) {
    throw new Error("MISSING_EXPECTED_OUTPUT");
  }

  if (!Array.isArray(input.target_files) || input.target_files.length === 0) {
    throw new Error("EMPTY_TARGET_FILES");
  }

  for (const file of input.target_files) {
    if (typeof file !== "string") {
      throw new Error("INVALID_TARGET_FILE");
    }
    if (isProtectedPath(file)) {
      throw new Error(`BLOCKED_PATH: ${file}`);
    }
  }

  if (input.skill !== undefined && !VALID_SKILLS.includes(input.skill)) {
    throw new Error(`INVALID_SKILL: ${input.skill}. Must be one of: ${VALID_SKILLS.join(", ")}`);
  }

  if (input.constraints !== undefined && !Array.isArray(input.constraints)) {
    throw new Error("CONSTRAINTS_MUST_BE_ARRAY");
  }

  if (input.operation === "write") {
    if (typeof input.instructions !== "string" || !input.instructions.trim()) {
      throw new Error("MISSING_INSTRUCTIONS");
    }
  }
}