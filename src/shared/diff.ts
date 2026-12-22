import type { DiffHunk, DiffLine, FileDiff } from "./types";

export function parseUnifiedDiff(patch: string, fallbackPath = "file"): FileDiff {
  const lines = patch.replace(/\r\n/g, "\n").split("\n");
  let path = fallbackPath;
  const hunks: DiffHunk[] = [];
  let current: DiffHunk | null = null;
  let oldNo = 0;
  let newNo = 0;
  let additions = 0;
  let deletions = 0;

  for (const raw of lines) {
    if (raw.startsWith("diff --git ")) {
      const match = raw.match(/b\/(.+)$/);
      if (match) path = match[1];
      continue;
    }
    if (raw.startsWith("+++ ")) {
      const rest = raw.slice(4).trim();
      if (rest !== "/dev/null") path = rest.replace(/^b\//, "");
      continue;
    }
    if (raw.startsWith("--- ")) continue;
    if (raw.startsWith("index ") || raw.startsWith("new file") || raw.startsWith("deleted file")) continue;
    if (raw.startsWith("@@")) {
      const header = raw.match(/@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@(.*)$/);
      oldNo = header ? Number(header[1]) : 0;
      newNo = header ? Number(header[2]) : 0;
      current = { header: raw, lines: [] };
      hunks.push(current);
      continue;
    }
    if (!current) continue;
    if (raw.startsWith("+")) {
      current.lines.push({ type: "add", text: raw.slice(1), newNo });
      newNo += 1;
      additions += 1;
    } else if (raw.startsWith("-")) {
      current.lines.push({ type: "del", text: raw.slice(1), oldNo });
      oldNo += 1;
      deletions += 1;
    } else if (raw.startsWith("\\")) {
      current.lines.push({ type: "meta", text: raw });
    } else {
      const text = raw.startsWith(" ") ? raw.slice(1) : raw;
      current.lines.push({ type: "context", text, oldNo, newNo });
      oldNo += 1;
      newNo += 1;
    }
  }

  if (hunks.length === 0 && patch.trim()) {
    const fallbackLines: DiffLine[] = patch.split("\n").map((text) => ({ type: "context", text }));
    hunks.push({ header: path, lines: fallbackLines });
  }

  return { path, tool: "edit", additions, deletions, hunks, patch };
}

export function parseDisplayDiff(diff: string, path: string): FileDiff {
  const hunk: DiffHunk = { header: path, lines: [] };
  let additions = 0;
  let deletions = 0;
  for (const raw of diff.replace(/\r\n/g, "\n").split("\n")) {
    if (!raw) continue;
    const kind = raw[0];
    const rest = raw.slice(1);
    const numbered = rest.match(/^\s*(\d+)?\s?(.*)$/);
    const text = numbered ? numbered[2] : rest;
    const n = numbered && numbered[1] ? Number(numbered[1]) : undefined;
    if (kind === "+") {
      hunk.lines.push({ type: "add", text, newNo: n });
      additions += 1;
    } else if (kind === "-") {
      hunk.lines.push({ type: "del", text, oldNo: n });
      deletions += 1;
    } else {
      hunk.lines.push({ type: "context", text, oldNo: n, newNo: n });
    }
  }
  return { path, tool: "edit", additions, deletions, hunks: hunk.lines.length ? [hunk] : [] };
}

export function extractDiffFromTool(name: string, args: unknown, result: unknown): FileDiff | undefined {
  const record = isRecord(result) ? result : {};
  const details = isRecord(record.details) ? record.details : record;
  const path = stringField(args, "path") ?? stringField(details, "path") ?? stringField(details, "file") ?? "file";
  const patch = stringField(details, "patch") ?? stringField(record, "patch");
  const display = stringField(details, "diff") ?? stringField(record, "diff");
  if (patch && patch.includes("@@")) return { ...parseUnifiedDiff(patch, path), tool: name, patch };
  if (display && /^[+\- ]?\s*\d+ /.test(display.split("\n")[0] ?? "")) {
    return { ...parseDisplayDiff(display, path), tool: name };
  }
  if (patch) return { ...parseUnifiedDiff(patch, path), tool: name, patch };
  if (display && (display.includes("\n+") || display.includes("\n-") || display.startsWith("+"))) {
    return { ...parseUnifiedDiff(display, path), tool: name, patch: display };
  }
  if (name === "write") {
    const contents = stringField(args, "content") ?? stringField(args, "contents") ?? stringField(details, "content");
    if (contents) {
      const hunk: DiffHunk = {
        header: `@@ -0,0 +1,${contents.split("\n").length} @@`,
        lines: contents.split("\n").map((text, i) => ({ type: "add", text, newNo: i + 1 })),
      };
      return {
        path,
        tool: name,
        additions: hunk.lines.length,
        deletions: 0,
        hunks: [hunk],
      };
    }
  }
  return undefined;
}

export function collectDiffs(diffs: FileDiff[], next?: FileDiff): FileDiff[] {
  if (!next) return diffs;
  const index = diffs.findIndex((item) => item.path === next.path);
  if (index === -1) return [...diffs, next];
  const copy = diffs.slice();
  copy[index] = next;
  return copy;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function stringField(value: unknown, key: string): string | undefined {
  if (!isRecord(value)) return undefined;
  const field = value[key];
  return typeof field === "string" && field.trim() ? field : undefined;
}
