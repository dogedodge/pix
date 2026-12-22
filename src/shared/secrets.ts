const SECRET_KEYS = new Set([
  "key",
  "apikey",
  "api_key",
  "access",
  "refresh",
  "password",
  "secret",
  "token",
  "authorization",
  "cookie",
]);

const SECRET_PATTERN = /(sk-[a-z0-9_-]{8,}|ghp_[a-z0-9]{8,}|xox[baprs]-[\w-]{8,}|ya29\.[a-z0-9._-]{8,}|bearer\s+[a-z0-9._-]+)/gi;

export function isSecretFieldName(name: string): boolean {
  return SECRET_KEYS.has(name.toLowerCase().replaceAll(/[-_]/g, ""));
}

export function maskSecret(value: string | undefined): { present: boolean; hint: string } {
  if (!value || !value.trim()) return { present: false, hint: "" };
  const trimmed = value.trim();
  if (trimmed.startsWith("$") || trimmed.startsWith("!")) return { present: true, hint: trimmed };
  return { present: true, hint: "••••••••" };
}

export function redactText(value: string): string {
  return value.replace(SECRET_PATTERN, "[redacted]");
}

export function redactUnknown(value: unknown, key?: string): unknown {
  if (key && isSecretFieldName(key)) {
    if (typeof value === "string") return maskSecret(value).hint || "[redacted]";
    return "[redacted]";
  }
  if (typeof value === "string") return redactText(value);
  if (Array.isArray(value)) return value.map((item) => redactUnknown(item));
  if (value && typeof value === "object") {
    const next: Record<string, unknown> = {};
    for (const [name, nested] of Object.entries(value as Record<string, unknown>)) {
      next[name] = redactUnknown(nested, name);
    }
    return next;
  }
  return value;
}

export function emptyPiConfig(agentDir: string, projectDir: string | null): import("./types").PiConfigSnapshot {
  return {
    agentDir,
    projectDir,
    projectTrusted: true,
    userSettings: {},
    projectSettings: {},
    userMcpText: "{\n  \"mcpServers\": {}\n}\n",
    projectMcpText: "{\n  \"mcpServers\": {}\n}\n",
    keybindingsText: "{}\n",
    models: [],
    userAgents: "",
    userSystem: "",
    userAppend: "",
    projectSystem: "",
    projectAppend: "",
    errors: [],
  };
}
