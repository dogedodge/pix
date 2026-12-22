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
  const ready = sources.length > 0;
  return {
    ready,
    sources,
    authFile,
    guidance: ready
      ? [`Using ${sources[0]}.`]
      : [
          "pix did not find a pi provider credential.",
          "In a terminal, run `pi` then `/login` and pick a provider (OAuth or API key). That writes ~/.pi/agent/auth.json.",
          "Or export a key before launching pix, for example ANTHROPIC_API_KEY, OPENAI_API_KEY, or OPENROUTER_API_KEY.",
          "You can still open a folder and replay a local demo thread without a key.",
        ],
  };
}
