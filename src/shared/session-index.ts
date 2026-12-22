import { readdir, readFile, stat } from "node:fs/promises";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { basename, join } from "node:path";
import { titleFromPreview } from "./format";
import type { ThreadInfo } from "./types";

export interface SessionRecord {
  path: string;
  id: string;
  cwd: string;
  name?: string;
  created: number;
  modified: number;
  messageCount: number;
  firstMessage: string;
}

export function getAgentDir(env: NodeJS.ProcessEnv = process.env): string {
  return env.PI_CODING_AGENT_DIR || join(homedir(), ".pi", "agent");
}

export function getSessionsRoot(env: NodeJS.ProcessEnv = process.env): string {
  if (env.PI_CODING_AGENT_SESSION_DIR) return env.PI_CODING_AGENT_SESSION_DIR;
  return join(getAgentDir(env), "sessions");
}

export function encodeSessionDir(cwd: string, sessionsRoot: string): string {
  const resolved = cwd.replace(/\\/g, "/");
  const safePath = `--${resolved.replace(/^[/\\]/, "").replace(/[/\\:]/g, "-")}--`;
  return join(sessionsRoot, safePath);
}

export async function listSessionsForCwd(cwd: string, sessionsRoot = getSessionsRoot()): Promise<SessionRecord[]> {
  const dir = encodeSessionDir(cwd, sessionsRoot);
  return readSessionDir(dir, cwd);
}

export async function listAllSessions(sessionsRoot = getSessionsRoot()): Promise<SessionRecord[]> {
  if (!existsSync(sessionsRoot)) return [];
  const entries = await readdir(sessionsRoot, { withFileTypes: true });
  const dirs = entries.filter((entry) => entry.isDirectory()).map((entry) => join(sessionsRoot, entry.name));
  const nested = await Promise.all(dirs.map((dir) => readSessionDir(dir)));
  return nested.flat().sort((a, b) => b.modified - a.modified);
}

export function sessionToThread(session: SessionRecord, projectId: string): ThreadInfo {
  return {
    id: session.path,
    projectId,
    path: session.path,
    name: session.name || titleFromPreview(session.firstMessage) || "Untitled thread",
    preview: session.firstMessage,
    created: session.created,
    modified: session.modified,
    messageCount: session.messageCount,
  };
}

async function readSessionDir(dir: string, expectedCwd?: string): Promise<SessionRecord[]> {
  if (!existsSync(dir)) return [];
  let files: string[] = [];
  try {
    files = (await readdir(dir)).filter((file) => file.endsWith(".jsonl")).map((file) => join(dir, file));
  } catch {
    return [];
  }
  const records = await Promise.all(files.map((file) => readSessionFile(file)));
  return records
    .filter((record): record is SessionRecord => Boolean(record))
    .filter((record) => !expectedCwd || pathsEqual(record.cwd, expectedCwd) || record.cwd === "")
    .sort((a, b) => b.modified - a.modified);
}

async function readSessionFile(filePath: string): Promise<SessionRecord | null> {
  try {
    const [body, info] = await Promise.all([readFile(filePath, "utf8"), stat(filePath)]);
    const lines = body.split(/\n/).filter((line) => line.trim());
    if (!lines.length) return null;
    const header = JSON.parse(lines[0]) as Record<string, unknown>;
    const id = String(header.id ?? basename(filePath).replace(/\.jsonl$/, ""));
    const cwd = String(header.cwd ?? "");
    const created = Date.parse(String(header.timestamp ?? "")) || info.birthtimeMs || info.mtimeMs;
    let name: string | undefined;
    let firstMessage = "";
    let messageCount = 0;
    for (const line of lines.slice(1)) {
      let entry: Record<string, unknown>;
      try {
        entry = JSON.parse(line) as Record<string, unknown>;
      } catch {
        continue;
      }
      if (entry.type === "session_info" && typeof entry.name === "string") name = entry.name;
      if (entry.type === "message") {
        messageCount += 1;
        if (!firstMessage) {
          const message = entry.message as Record<string, unknown> | undefined;
          if (message?.role === "user") firstMessage = messageText(message.content);
        }
      }
    }
    return {
      path: filePath,
      id,
      cwd,
      name,
      created,
      modified: info.mtimeMs,
      messageCount,
      firstMessage,
    };
  } catch {
    return null;
  }
}

function messageText(content: unknown): string {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content
    .map((part) => (typeof part === "object" && part && "text" in part ? String((part as { text: unknown }).text) : ""))
    .join("\n")
    .trim();
}

function pathsEqual(a: string, b: string): boolean {
  return a.replace(/\\/g, "/").replace(/\/+$/, "") === b.replace(/\\/g, "/").replace(/\/+$/, "");
}
