import { Contract } from "./contracts.js";
import path from "path";

const PROTECTED_PATHS = [
  "/.claude",
  "/etc",
  "/sys",
  "/proc",
  "/root",
];

function isProtectedPath(filePath: string): boolean {
  const normalized = path.normalize(filePath);
  const absolute = path.isAbsolute(normalized) ? normalized : path.resolve(normalized);

  return PROTECTED_PATHS.some(
    (protected_) => absolute.startsWith(protected_) || absolute.includes("/.claude/")
  );
}

export function validateContract(input: any): asserts input is Contract {
  if (!input || typeof input !== "object") {
    throw new Error("INVALID_CONTRACT");
  }

  if (!["read", "write"].includes(input.operation)) {
    throw new Error("INVALID_OPERATION");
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

  if (input.operation === "write") {
    if (!input.instructions || typeof input.instructions !== "string") {
      throw new Error("MISSING_INSTRUCTIONS");
    }
  }
}