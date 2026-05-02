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
  systemPrompt: string;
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

function loadSystemPrompt(promptPath: string): string {
  try {
    const fullPath = path.join(__dirname, "..", promptPath);
    return fs.readFileSync(fullPath, "utf-8");
  } catch (err) {
    throw new Error(`Failed to load system prompt from ${promptPath}: ${err instanceof Error ? err.message : String(err)}`);
  }
}

export function loadModelConfig(configName: string): LoadedConfig {
  const registry = loadModelsRegistry();

  if (!registry[configName]) {
    const availableConfigs = Object.keys(registry);
    throw new Error(
      `Configuration "${configName}" not found. Available configurations: ${availableConfigs.join(", ")}`,
    );
  }

  const config = registry[configName];
  const substituted = substituteTemplateVariables(config) as LoadedConfig;

  // Load system prompt from file if it's a path
  if (typeof substituted.systemPrompt === "string" && substituted.systemPrompt.includes("/")) {
    substituted.systemPrompt = loadSystemPrompt(substituted.systemPrompt);
  }

  return substituted;
}

export function listAvailableConfigs(): string[] {
  const registry = loadModelsRegistry();
  return Object.keys(registry);
}
