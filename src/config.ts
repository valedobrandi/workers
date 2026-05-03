import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

interface LoadedConfig {
  provider: "claude" | "copilot";
  model: string;
  command: string;
  args: string[];
  env: Record<string, string>;
  /** Absolute or project-relative path to the system prompt file. */
  systemPrompt?: string;
  metadata?: {
    testedDate?: string;
    notes?: string;
  };
}

interface ModelConfigsRegistry {
  [configName: string]: LoadedConfig;
}

function loadModelsRegistry(): ModelConfigsRegistry {
  const registryPath = path.join(__dirname, "../config/models.json");
  const registryContent = fs.readFileSync(registryPath, "utf-8");
  return JSON.parse(registryContent);
}

function substituteTemplateVariables(value: unknown): unknown {
  if (typeof value === "string") {
    return value.replace(/\{\{\s*(\w+)\s*\}\}/g, (_, varName) => {
      const envValue = process.env[varName];
      if (!envValue) {
        throw new Error(`Missing required environment variable: ${varName}`);
      }
      return envValue;
    });
  }

  if (typeof value === "object" && value !== null) {
    if (Array.isArray(value)) {
      return value.map(substituteTemplateVariables);
    }
    return Object.fromEntries(
      Object.entries(value).map(([k, v]) => [k, substituteTemplateVariables(v)]),
    );
  }

  return value;
}

export function loadModelConfig(configName: string): LoadedConfig {
  const registry = loadModelsRegistry();

  if (!registry[configName]) {
    const availableConfigs = Object.keys(registry);
    throw new Error(
      `Configuration "${configName}" not found. Available configurations: ${availableConfigs.join(", ")}`,
    );
  }

  // Read raw entry before template substitution so we can access systemPrompt path
  // (it may contain an absolute path, not a template variable)
  const raw = registry[configName] as unknown as Record<string, unknown>;
  const systemPromptFilePath: string | undefined =
    typeof raw.systemPrompt === "string" ? raw.systemPrompt : undefined;

  const config = registry[configName];
  const substituted = substituteTemplateVariables(config) as LoadedConfig;

  substituted.args = substituted.args.flatMap((s) => s.split(" "));

  // Resolve system prompt content from one of two sources:
  //
  //   A) Top-level "systemPrompt" field (absolute or project-relative path).
  //      Takes precedence. The args must still contain "--system-prompt" as a
  //      flag — we inject the file content as the value after that flag.
  //      If the slot after the flag is already occupied by another flag (e.g. "-p"),
  //      we splice the content in between.
  //
  //   B) Inline path in args: ["--system-prompt", "src/prompts/worker.txt", "-p"]
  //      The element after the flag is treated as a project-relative path and
  //      replaced with the file contents.

  const systemPromptIndex = substituted.args.indexOf("--system-prompt");

  if (systemPromptFilePath) {
    // Source A
    const resolved = path.isAbsolute(systemPromptFilePath)
      ? systemPromptFilePath
      : path.join(__dirname, "..", systemPromptFilePath);

    if (!fs.existsSync(resolved)) {
      throw new Error(
        `System prompt file not found: ${resolved} (from "systemPrompt" field in config "${configName}")`,
      );
    }
    const content = fs.readFileSync(resolved, "utf-8");

    if (systemPromptIndex === -1) {
      process.stderr.write(
        `[CONFIG] Warning: "systemPrompt" is set but "--system-prompt" flag is absent from args ` +
        `in config "${configName}". The system prompt will not be passed to the CLI.\n`,
      );
    } else {
      const nextArg = substituted.args[systemPromptIndex + 1];
      if (nextArg && !nextArg.startsWith("-")) {
        // Next slot had a placeholder path — overwrite it with content
        substituted.args[systemPromptIndex + 1] = content;
      } else {
        // Flag immediately followed by another flag or end-of-array — splice in content
        substituted.args.splice(systemPromptIndex + 1, 0, content);
      }
    }
  } else if (systemPromptIndex !== -1) {
    // Source B — next arg must be a file path, not another flag
    const nextArg = substituted.args[systemPromptIndex + 1];

    if (!nextArg || nextArg.startsWith("-")) {
      throw new Error(
        `models.json config "${configName}": "--system-prompt" flag is missing its file path. ` +
        `Either add a "systemPrompt" top-level field, or place the path after the flag in args. ` +
        `Example: ["--system-prompt", "src/prompts/worker.txt", "-p"]`,
      );
    }

    const promptPath = path.join(__dirname, "..", nextArg);
    if (!fs.existsSync(promptPath)) {
      throw new Error(
        `System prompt file not found: ${promptPath} (resolved from "${nextArg}" in args)`,
      );
    }
    substituted.args[systemPromptIndex + 1] = fs.readFileSync(promptPath, "utf-8");
  }

  const readIndex = substituted.args.indexOf("--read");
  if (readIndex !== -1 && readIndex + 1 < substituted.args.length) {
    substituted.args[readIndex + 1] = path.resolve(__dirname, "..", substituted.args[readIndex + 1]);
  }

  return substituted;
}

export function listAvailableConfigs(): string[] {
  const registry = loadModelsRegistry();
  return Object.keys(registry);
}