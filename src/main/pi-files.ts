import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { formatJson, parseJsonObject, setByPath } from "../shared/json-path";
import {
  removeCustomProvider,
  upsertCustomProvider,
  viewCustomProviders,
  type ModelsFile,
} from "../shared/models-file";
import { emptyPiConfig } from "../shared/secrets";
import { fieldByPath, validateSetting } from "../shared/settings-fields";
import { getAgentDir } from "../shared/session-index";
import type { ConfigKind, ConfigScope, CustomProviderForm, PiConfigSnapshot } from "../shared/types";

export function projectPiDir(cwd: string): string {
  return join(cwd, ".pi");
}

function settingsPath(scope: ConfigScope, cwd: string): string {
  return join(scope === "user" ? getAgentDir() : projectPiDir(cwd), "settings.json");
}

function mcpPath(scope: ConfigScope, cwd: string): string {
  return join(scope === "user" ? getAgentDir() : projectPiDir(cwd), "mcp.json");
}

function markdownPath(kind: "agents" | "system" | "appendSystem", scope: ConfigScope, cwd: string): string {
  const dir = scope === "user" ? getAgentDir() : projectPiDir(cwd);
  if (kind === "agents") return join(dir, "AGENTS.md");
  if (kind === "system") return join(dir, "SYSTEM.md");
  return join(dir, "APPEND_SYSTEM.md");
}

function readText(path: string): string {
  if (!existsSync(path)) return "";
  return readFileSync(path, "utf8");
}

function readJsonFile(path: string): Record<string, unknown> {
  if (!existsSync(path)) return {};
  const text = readFileSync(path, "utf8").trim();
  if (!text) return {};
  return parseJsonObject(text);
}

function writeText(path: string, text: string): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text.endsWith("\n") ? text : `${text}\n`);
}

export function loadPiConfig(cwd: string): PiConfigSnapshot {
  const agentDir = getAgentDir();
  const projectDir = projectPiDir(cwd);
  const errors: string[] = [];
  const snapshot = emptyPiConfig(agentDir, existsSync(projectDir) ? projectDir : projectDir);
  snapshot.projectDir = projectDir;
  try {
    snapshot.userSettings = readJsonFile(join(agentDir, "settings.json"));
  } catch (error) {
    errors.push(`User settings.json: ${error instanceof Error ? error.message : String(error)}`);
  }
  try {
    snapshot.projectSettings = existsSync(join(projectDir, "settings.json"))
      ? readJsonFile(join(projectDir, "settings.json"))
      : {};
  } catch (error) {
    errors.push(`Project settings.json: ${error instanceof Error ? error.message : String(error)}`);
  }
  snapshot.userMcpText = existsSync(join(agentDir, "mcp.json"))
    ? readText(join(agentDir, "mcp.json"))
    : snapshot.userMcpText;
  snapshot.projectMcpText = existsSync(join(projectDir, "mcp.json"))
    ? readText(join(projectDir, "mcp.json"))
    : snapshot.projectMcpText;
  snapshot.keybindingsText = existsSync(join(agentDir, "keybindings.json"))
    ? readText(join(agentDir, "keybindings.json"))
    : snapshot.keybindingsText;
  try {
    const models = existsSync(join(agentDir, "models.json"))
      ? (readJsonFile(join(agentDir, "models.json")) as ModelsFile)
      : { providers: {} };
    snapshot.models = viewCustomProviders(models);
  } catch (error) {
    errors.push(`models.json: ${error instanceof Error ? error.message : String(error)}`);
  }
  snapshot.userAgents = readText(join(agentDir, "AGENTS.md"));
  snapshot.userSystem = readText(join(agentDir, "SYSTEM.md"));
  snapshot.userAppend = readText(join(agentDir, "APPEND_SYSTEM.md"));
  snapshot.projectSystem = readText(join(projectDir, "SYSTEM.md"));
  snapshot.projectAppend = readText(join(projectDir, "APPEND_SYSTEM.md"));
  snapshot.errors = errors;
  return snapshot;
}

export function patchSetting(cwd: string, scope: ConfigScope, path: string, value: unknown): void {
  const field = fieldByPath(path);
  if (!field) throw new Error(`Unknown setting ${path}`);
  if (field.scope === "user" && scope === "project") {
    throw new Error(`${path} can only be set in user settings (~/.pi/agent).`);
  }
  const error = validateSetting(path, value);
  if (error) throw new Error(`${path}: ${error}`);
  const file = settingsPath(scope, cwd);
  const current = existsSync(file) ? readJsonFile(file) : {};
  const next = setByPath(current, path, value);
  if (!next.$schema) next.$schema = "https://pi.dev/schemas/settings.schema.json";
  writeText(file, formatJson(next));
}

export function writeConfigText(
  cwd: string,
  kind: Exclude<ConfigKind, "settings" | "models">,
  scope: ConfigScope,
  text: string,
): void {
  if (kind === "mcp") {
    parseJsonObject(text || "{}");
    writeText(mcpPath(scope, cwd), text.trim() ? formatJson(parseJsonObject(text)) : '{\n  "mcpServers": {}\n}\n');
    return;
  }
  if (kind === "keybindings") {
    if (scope !== "user") throw new Error("keybindings.json is user-level only.");
    parseJsonObject(text || "{}");
    writeText(join(getAgentDir(), "keybindings.json"), formatJson(parseJsonObject(text || "{}")));
    return;
  }
  if (kind === "agents" && scope !== "user") throw new Error("AGENTS.md in pix is edited at user scope.");
  writeText(markdownPath(kind, scope, cwd), text);
}

export function saveCustomProvider(form: CustomProviderForm): void {
  const path = join(getAgentDir(), "models.json");
  const current = existsSync(path) ? (readJsonFile(path) as ModelsFile) : {};
  const next = upsertCustomProvider(current, form);
  if (!next.$schema) next.$schema = "https://pi.dev/schemas/models.schema.json";
  writeText(path, formatJson(next));
}

export function deleteCustomProvider(providerId: string): void {
  const path = join(getAgentDir(), "models.json");
  if (!existsSync(path)) return;
  const next = removeCustomProvider(readJsonFile(path) as ModelsFile, providerId);
  writeText(path, formatJson(next));
}
