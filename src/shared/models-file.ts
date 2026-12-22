import { maskSecret } from "./secrets";
import type { CustomProviderForm, CustomProviderView } from "./types";
import { CHAT_APIS } from "./settings-fields";

export interface ModelsFile {
  $schema?: string;
  providers?: Record<string, Record<string, unknown>>;
  [key: string]: unknown;
}

const ID_PATTERN = /^[a-zA-Z][a-zA-Z0-9._-]*$/;

export function parseModelLines(text: string): Array<{ id: string; name?: string; api?: string }> {
  return text
    .split(/\n|,/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const [id, name, api] = line.split("|").map((part) => part.trim());
      return { id, ...(name ? { name } : {}), ...(api ? { api } : {}) };
    });
}

export function formatModelLines(models: Array<{ id: string; name?: string; api?: string }>): string {
  return models
    .map((model) => [model.id, model.name, model.api].filter(Boolean).join(" | "))
    .join("\n");
}

export function validateCustomProvider(form: CustomProviderForm): string | undefined {
  if (!ID_PATTERN.test(form.id.trim())) return "Provider id must start with a letter and use letters, digits, ., _, or -.";
  if (!form.baseUrl.trim()) return "Base URL is required for a custom provider.";
  try {
    new URL(form.baseUrl.trim());
  } catch {
    return "Base URL must be a valid URL.";
  }
  if (form.api && !CHAT_APIS.includes(form.api as (typeof CHAT_APIS)[number]) && !/^[a-z0-9-]+$/.test(form.api)) {
    return "API type looks invalid.";
  }
  const models = parseModelLines(form.modelsText);
  if (models.some((model) => !model.id)) return "Each model line needs an id.";
  return undefined;
}

export function viewCustomProviders(file: ModelsFile): CustomProviderView[] {
  const providers = file.providers ?? {};
  return Object.entries(providers).map(([id, raw]) => {
    const record = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
    const models = Array.isArray(record.models)
      ? record.models.flatMap((item) => {
          if (!item || typeof item !== "object") return [];
          const model = item as Record<string, unknown>;
          if (typeof model.id !== "string") return [];
          return [
            {
              id: model.id,
              ...(typeof model.name === "string" ? { name: model.name } : {}),
              ...(typeof model.api === "string" ? { api: model.api } : {}),
            },
          ];
        })
      : [];
    const key = typeof record.apiKey === "string" ? record.apiKey : undefined;
    const masked = maskSecret(key);
    return {
      id,
      name: typeof record.name === "string" ? record.name : undefined,
      baseUrl: typeof record.baseUrl === "string" ? record.baseUrl : undefined,
      api: typeof record.api === "string" ? record.api : undefined,
      authHeader: typeof record.authHeader === "boolean" ? record.authHeader : undefined,
      apiKeyPresent: masked.present,
      apiKeyHint: masked.hint,
      models,
    };
  });
}

export function upsertCustomProvider(file: ModelsFile, form: CustomProviderForm): ModelsFile {
  const providers = { ...(file.providers ?? {}) };
  const existing =
    providers[form.id] && typeof providers[form.id] === "object"
      ? { ...(providers[form.id] as Record<string, unknown>) }
      : {};
  existing.name = form.name.trim() || form.id;
  existing.baseUrl = form.baseUrl.trim();
  if (form.api.trim()) existing.api = form.api.trim();
  if (form.authHeader !== undefined) existing.authHeader = form.authHeader;
  if (form.apiKey && form.apiKey.trim()) existing.apiKey = form.apiKey.trim();
  const models = parseModelLines(form.modelsText);
  if (models.length) {
    const previous = Array.isArray(existing.models) ? (existing.models as Array<Record<string, unknown>>) : [];
    existing.models = models.map((model) => {
      const prior = previous.find((item) => item.id === model.id) ?? {};
      return { ...prior, ...model };
    });
  }
  providers[form.id] = existing;
  return { ...file, providers };
}

export function removeCustomProvider(file: ModelsFile, providerId: string): ModelsFile {
  const providers = { ...(file.providers ?? {}) };
  delete providers[providerId];
  return { ...file, providers };
}
