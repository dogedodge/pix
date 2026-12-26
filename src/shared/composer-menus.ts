import type { ModelInfo, ThinkingLevel } from "./types";

export const THINKING_LEVELS: ThinkingLevel[] = ["off", "minimal", "low", "medium", "high", "xhigh", "max"];

export function isThinkingLevel(value: unknown): value is ThinkingLevel {
  return typeof value === "string" && (THINKING_LEVELS as readonly string[]).includes(value);
}

export function parseThinkingLevels(raw: unknown): ThinkingLevel[] {
  const seen = new Set<ThinkingLevel>();
  const levels: ThinkingLevel[] = [];
  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (!isThinkingLevel(item) || seen.has(item)) continue;
      seen.add(item);
      levels.push(item);
    }
  }
  return levels.length ? levels : ["off"];
}

export function thinkingLevelsForDemo(model?: ModelInfo): ThinkingLevel[] {
  if (!model?.reasoning) return ["off"];
  if (model.provider === "openai") {
    return ["off", "minimal", "low", "medium", "high", "xhigh", "max"];
  }
  return ["off", "minimal", "low", "medium", "high"];
}

export function clampThinkingLevel(level: ThinkingLevel, available: ThinkingLevel[]): ThinkingLevel {
  if (available.includes(level)) return level;
  if (available.includes("medium")) return "medium";
  return available[0] ?? "off";
}

export function showEffortControl(levels: ThinkingLevel[]): boolean {
  return levels.some((level) => level !== "off");
}

export function filterModels(models: ModelInfo[], query: string): ModelInfo[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return models;
  return models.filter((model) => {
    const haystack = `${model.name ?? ""} ${model.id} ${model.provider}`.toLowerCase();
    return haystack.includes(needle);
  });
}

export function groupModelsByProvider(models: ModelInfo[]): Array<{ provider: string; models: ModelInfo[] }> {
  const groups: Array<{ provider: string; models: ModelInfo[] }> = [];
  const index = new Map<string, number>();
  for (const model of models) {
    const existing = index.get(model.provider);
    if (existing === undefined) {
      index.set(model.provider, groups.length);
      groups.push({ provider: model.provider, models: [model] });
    } else {
      groups[existing].models.push(model);
    }
  }
  return groups;
}
