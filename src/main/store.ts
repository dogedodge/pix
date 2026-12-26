import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import type { ProjectInfo, RunMode, ThemePreference } from "../shared/types";

export interface PersistedState {
  theme: ThemePreference;
  runMode: RunMode;
  projects: ProjectInfo[];
  lastProjectId?: string;
}

const DEFAULT_STATE: PersistedState = {
  theme: "system",
  runMode: "local",
  projects: [],
};

export function loadState(filePath: string): PersistedState {
  if (!existsSync(filePath)) return { ...DEFAULT_STATE, projects: [] };
  try {
    const parsed = JSON.parse(readFileSync(filePath, "utf8")) as Partial<PersistedState>;
    return {
      theme: parsed.theme === "dark" || parsed.theme === "light" || parsed.theme === "system" ? parsed.theme : "system",
      runMode: parsed.runMode === "worktree" ? "worktree" : "local",
      projects: Array.isArray(parsed.projects) ? parsed.projects.filter(isProject) : [],
      lastProjectId: parsed.lastProjectId,
    };
  } catch {
    return { ...DEFAULT_STATE, projects: [] };
  }
}

export function saveState(filePath: string, state: PersistedState): void {
  mkdirSync(dirname(filePath), { recursive: true });
  writeFileSync(filePath, `${JSON.stringify(state, null, 2)}\n`);
}

export function storePath(userData: string): string {
  return join(userData, "pix-state.json");
}

function isProject(value: unknown): value is ProjectInfo {
  if (!value || typeof value !== "object") return false;
  const record = value as Record<string, unknown>;
  return typeof record.id === "string" && typeof record.path === "string" && typeof record.name === "string";
}
