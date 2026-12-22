export function getByPath(root: Record<string, unknown>, path: string): unknown {
  if (!path) return root;
  let current: unknown = root;
  for (const part of path.split(".")) {
    if (!current || typeof current !== "object" || Array.isArray(current)) return undefined;
    current = (current as Record<string, unknown>)[part];
  }
  return current;
}

export function setByPath(root: Record<string, unknown>, path: string, value: unknown): Record<string, unknown> {
  const parts = path.split(".").filter(Boolean);
  if (parts.length === 0) return root;
  const next = cloneJson(root);
  let cursor: Record<string, unknown> = next;
  for (let i = 0; i < parts.length - 1; i += 1) {
    const key = parts[i];
    const existing = cursor[key];
    const child =
      existing && typeof existing === "object" && !Array.isArray(existing)
        ? { ...(existing as Record<string, unknown>) }
        : {};
    cursor[key] = child;
    cursor = child;
  }
  const last = parts[parts.length - 1];
  if (value === undefined) delete cursor[last];
  else cursor[last] = value;
  pruneEmpty(next);
  return next;
}

export function cloneJson<T>(value: T): T {
  return value === undefined ? value : (JSON.parse(JSON.stringify(value)) as T);
}

function pruneEmpty(value: Record<string, unknown>): void {
  for (const [key, nested] of Object.entries(value)) {
    if (nested && typeof nested === "object" && !Array.isArray(nested)) {
      pruneEmpty(nested as Record<string, unknown>);
      if (Object.keys(nested as object).length === 0) delete value[key];
    }
  }
}

export function parseJsonObject(text: string, fallback: Record<string, unknown> = {}): Record<string, unknown> {
  const trimmed = text.trim();
  if (!trimmed) return { ...fallback };
  const parsed: unknown = JSON.parse(trimmed);
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("Expected a JSON object");
  }
  return parsed as Record<string, unknown>;
}

export function formatJson(value: unknown): string {
  return `${JSON.stringify(value, null, 2)}\n`;
}
