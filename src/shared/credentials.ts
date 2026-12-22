import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { getAgentDir } from "./session-index";
import type { CredentialStatus } from "./types";

export const PROVIDER_ENV: Array<{ env: string; label: string }> = [
  { env: "ANTHROPIC_API_KEY", label: "Anthropic" },
  { env: "OPENAI_API_KEY", label: "OpenAI" },
  { env: "OPENROUTER_API_KEY", label: "OpenRouter" },
  { env: "GEMINI_API_KEY", label: "Google Gemini" },
  { env: "GROQ_API_KEY", label: "Groq" },
  { env: "DEEPSEEK_API_KEY", label: "DeepSeek" },
  { env: "MISTRAL_API_KEY", label: "Mistral" },
  { env: "XAI_API_KEY", label: "xAI" },
  { env: "RADIUS_API_KEY", label: "Radius" },
  { env: "AI_GATEWAY_API_KEY", label: "Vercel AI Gateway" },
];

export function inspectCredentials(env: NodeJS.ProcessEnv = process.env, agentDir = getAgentDir(env)): CredentialStatus {
  const sources: string[] = [];
  for (const item of PROVIDER_ENV) {
    if (env[item.env]?.trim()) sources.push(`${item.label} via ${item.env}`);
  }
  const authFile = join(agentDir, "auth.json");
  if (existsSync(authFile)) {
    try {
      const raw = readFileSync(authFile, "utf8");
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      const providers = Object.keys(parsed).filter((key) => parsed[key] && typeof parsed[key] === "object");
      if (providers.length) sources.push(`pi auth.json (${providers.join(", ")})`);
      else if (raw.trim() && raw.trim() !== "{}") sources.push("pi auth.json");
    } catch {
      sources.push("pi auth.json (unreadable)");
    }
  }
  const fromModels = inspectModelsJson(agentDir, env);
  if (fromModels.length) sources.push(`pi models.json (${fromModels.join(", ")})`);
  const ready = sources.length > 0;
  return {
    ready,
    sources,
    authFile,
    guidance: ready
      ? [`Using ${sources[0]}.`]
      : [
          "pix did not find a pi provider credential.",
          "Open Settings → 账户 / 模型供应商 and sign in with an API key or OAuth. Credentials are stored in ~/.pi/agent/auth.json.",
          "You can still open a folder and replay a local demo thread without a key.",
        ],
  };
}

/**
 * Same rules as pi 1.11.0 `configuredRequestAuthStatus` (provider-composer.js):
 * a models.json `apiKey` is usable when it is a `!command`, a `$NAME` / `${NAME}`
 * template whose env vars resolve, or any other literal (including dummy keys for
 * local servers). `authHeader` only affects how a resolved key is sent; it does
 * not make a provider configured on its own. A provider with no `apiKey` is not
 * configured via models.json.
 */
function inspectModelsJson(agentDir: string, env: NodeJS.ProcessEnv): string[] {
  const modelsFile = join(agentDir, "models.json");
  if (!existsSync(modelsFile)) return [];
  try {
    const parsed = JSON.parse(readFileSync(modelsFile, "utf8")) as { providers?: unknown };
    const providers = parsed.providers;
    if (!providers || typeof providers !== "object" || Array.isArray(providers)) return [];
    const ready: string[] = [];
    for (const [id, raw] of Object.entries(providers as Record<string, unknown>)) {
      if (!raw || typeof raw !== "object" || Array.isArray(raw)) continue;
      const apiKey = (raw as Record<string, unknown>).apiKey;
      if (typeof apiKey !== "string") continue;
      if (isModelsJsonApiKeyConfigured(apiKey, env)) ready.push(id);
    }
    return ready;
  } catch {
    return [];
  }
}

function isModelsJsonApiKeyConfigured(apiKey: string, env: NodeJS.ProcessEnv): boolean {
  if (apiKey.startsWith("!")) return true;
  const names = modelsJsonEnvVarNames(apiKey);
  return names.every((name) => Boolean(env[name] || process.env[name]));
}

function modelsJsonEnvVarNames(config: string): string[] {
  const names: string[] = [];
  let index = 0;
  while (index < config.length) {
    const dollar = config.indexOf("$", index);
    if (dollar < 0) break;
    const next = config[dollar + 1];
    if (next === "$" || next === "!") {
      index = dollar + 2;
      continue;
    }
    if (next === "{") {
      const end = config.indexOf("}", dollar + 2);
      if (end < 0) {
        index = dollar + 1;
        continue;
      }
      const name = config.slice(dollar + 2, end);
      if (/^[A-Za-z_][A-Za-z0-9_]*$/.test(name) && !names.includes(name)) names.push(name);
      index = end + 1;
      continue;
    }
    const match = config.slice(dollar + 1).match(/^[A-Za-z_][A-Za-z0-9_]*/);
    if (match) {
      if (!names.includes(match[0])) names.push(match[0]);
      index = dollar + 1 + match[0].length;
      continue;
    }
    index = dollar + 1;
  }
  return names;
}
