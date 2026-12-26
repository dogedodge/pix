import { useEffect, useMemo, useRef, useState } from "react";
import { showEffortControl } from "../../shared/composer-menus";
import type { AppSnapshot, PixBridge, PixEvent } from "../../shared/types";
import { formatRelativeTime, formatTokens } from "../../shared/format";
import { EffortMenu, ModelMenu } from "./ComposerMenus";
import { Markdown } from "./markdown";
import { SettingsPage } from "./SettingsPage";
import {
  IconCheck,
  IconChevron,
  IconClose,
  IconDots,
  IconFile,
  IconFolder,
  IconMessage,
  IconMoon,
  IconPanel,
  IconPaperclip,
  IconPlus,
  IconSearch,
  IconSend,
  IconSettings,
  IconStop,
  IconSun,
  IconTerminal,
  IconWarning,
  PixMark,
} from "./icons";

const SUGGESTIONS = [
  "Summarize this repository",
  "Add a greet helper to src/hello.ts",
  "Find failing tests and propose a fix",
  "Explain the project layout",
];

export function App({ bridge }: { bridge: PixBridge }) {
  const [snap, setSnap] = useState<AppSnapshot | null>(null);
  const [sidebar, setSidebar] = useState(true);
  const [review, setReview] = useState(true);
  const initialView = new URLSearchParams(window.location.search).get("view");
  const [page, setPage] = useState<"threads" | "settings">(
    initialView === "accounts" ||
      initialView === "settings" ||
      initialView === "pi-config" ||
      initialView === "login" ||
      initialView === "appearance"
      ? "settings"
      : "threads",
  );
  const [search, setSearch] = useState(false);
  const [query, setQuery] = useState("");
  const [draft, setDraft] = useState("");
  const [openMenu, setOpenMenu] = useState<"model" | "effort" | null>(null);
  const menusRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let mounted = true;
    void bridge.getSnapshot().then((value) => {
      if (mounted) setSnap(value);
    });
    const stop = bridge.onEvent((event: PixEvent) => {
      if (event.type === "snapshot") setSnap(event.snapshot);
      if (event.type === "items") {
        setSnap((prev) =>
          prev ? { ...prev, items: event.items, diffs: event.diffs, streaming: event.streaming } : prev,
        );
      }
    });
    return () => {
      mounted = false;
      stop();
    };
  }, [bridge]);

  useEffect(() => {
    if (!snap) return;
    document.documentElement.dataset.theme = snap.resolvedTheme;
  }, [snap]);

  useEffect(() => {
    if (!openMenu) return;
    const onPointer = (event: MouseEvent) => {
      if (!(event.target instanceof Node)) return;
      if (!menusRef.current?.contains(event.target)) setOpenMenu(null);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpenMenu(null);
    };
    window.addEventListener("mousedown", onPointer);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("mousedown", onPointer);
      window.removeEventListener("keydown", onKey);
    };
  }, [openMenu]);

  const selectedThread = useMemo(
    () => snap?.threads.find((item) => item.id === snap.selectedThreadId),
    [snap],
  );

  if (!snap) {
    return (
      <div className="app">
        <div className="empty-home">
          <PixMark className="mark" />
          <h2>pix</h2>
          <p>Starting…</p>
        </div>
      </div>
    );
  }

  const empty = !selectedThread || (snap.items.length === 0 && !snap.streaming);
  const hits = snap.threads.filter((thread) =>
    `${thread.name} ${thread.preview}`.toLowerCase().includes(query.toLowerCase()),
  );

  return (
    <div className={`app ${sidebar ? "" : "sidebar-collapsed"}`}>
      <nav className="rail">
        <PixMark className="rail-mark" />
        <button className={`rail-btn ${page === "threads" ? "active" : ""}`} title="Threads" onClick={() => setPage("threads")}>
          <IconMessage />
        </button>
        <button className="rail-btn" title="Search" onClick={() => setSearch(true)}>
          <IconSearch />
        </button>
        <button className="rail-btn" title="Open folder" onClick={() => void bridge.openFolder()}>
          <IconFolder />
        </button>
        <div className="rail-spacer" />
        <button
          className="rail-btn"
          title="Toggle theme"
          onClick={() => void bridge.setTheme(snap.resolvedTheme === "dark" ? "light" : "dark")}
        >
          {snap.resolvedTheme === "dark" ? <IconSun /> : <IconMoon />}
        </button>
        <button className={`rail-btn ${page === "settings" ? "active" : ""}`} title="Settings" onClick={() => setPage("settings")}>
          <IconSettings />
        </button>
      </nav>

      {sidebar && (
        <aside className="sidebar">
          <div className="sidebar-head">
            <div className="workspace-name">{currentProjectName(snap)}</div>
            <button className="icon-btn" title="Hide sidebar" onClick={() => setSidebar(false)}>
              <IconPanel />
            </button>
          </div>
          <div className="sidebar-actions">
            <button className="nav-row" onClick={() => void bridge.newThread()}>
              <IconPlus /> New thread
            </button>
            <button className="nav-row" onClick={() => setSearch(true)}>
              <IconSearch /> Search
            </button>
          </div>
          <div className="sidebar-scroll">
            <div className="section-label">Projects</div>
            {snap.projects.map((project) => (
              <div className="project-group" key={project.id}>
                <button
                  className="project-head"
                  onClick={() => void bridge.selectProject(project.id)}
                >
                  <IconChevron className={`chevron ${snap.selectedProjectId === project.id ? "open" : ""}`} />
                  <IconFolder />
                  <span>{project.name}</span>
                </button>
                {snap.selectedProjectId === project.id &&
                  snap.threads.map((thread) => (
                    <button
                      key={thread.id}
                      className={`thread-row ${thread.id === snap.selectedThreadId ? "active" : ""}`}
                      onClick={() => {
                        setPage("threads");
                        void bridge.openThread(thread.id);
                      }}
                    >
                      <span className={`dot ${thread.running ? "running" : ""}`} />
                      <span className="meta">
                        <span className="title">{thread.name}</span>
                        <span className="preview">
                          {formatRelativeTime(thread.modified)}
                          {thread.preview ? ` · ${thread.preview}` : ""}
                        </span>
                      </span>
                    </button>
                  ))}
              </div>
            ))}
          </div>
          <div className="sidebar-foot">
            <button className="nav-row" onClick={() => void bridge.openFolder()}>
              <IconFolder /> Open project folder
            </button>
          </div>
        </aside>
      )}

      <section className="main">
        {page === "settings" ? (
          <SettingsPage
            snap={snap}
            bridge={bridge}
            initialTab={initialView === "pi-config" ? "config" : initialView === "appearance" ? "appearance" : "accounts"}
          />
        ) : (
          <div className="thread">
            <div className="thread-bar">
              {!sidebar && (
                <button className="icon-btn" onClick={() => setSidebar(true)}>
                  <IconPanel />
                </button>
              )}
              <IconFolder />
              <h1>{selectedThread?.name ?? "New thread"}</h1>
              {snap.engine === "demo" && <span className="badge">demo</span>}
              {snap.diffs.length > 0 && <span className="badge">{snap.diffs.length} files</span>}
              <button className="ghost" title="Terminal is stubbed">
                <IconTerminal /> Terminal
              </button>
              <button className="icon-btn" title="More">
                <IconDots />
              </button>
              <button className={`icon-btn ${review ? "active" : ""}`} title="Review" onClick={() => setReview((v) => !v)}>
                <IconPanel />
              </button>
            </div>

            <div className="thread-body">
              {empty ? (
                <div className="empty-home">
                  <PixMark className="mark" />
                  <h2>What should we work on?</h2>
                  <p>
                    Open a local folder, then ask pix. Coding work is done by the pi agent — streamed here with tools,
                    command output, and diffs.
                  </p>
                  <div className="suggestions">
                    {SUGGESTIONS.map((item) => (
                      <button key={item} className="chip" onClick={() => void send(item)}>
                        {item}
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="thread-col">
                  {snap.items.map((item) => {
                    if (item.kind === "user") {
                      return (
                        <div className="user-row" key={item.id}>
                          <div className="user-bubble">{item.text}</div>
                        </div>
                      );
                    }
                    if (item.kind === "assistant") {
                      return (
                        <div className="assistant" key={item.id}>
                          {item.blocks.map((block, index) => {
                            if (block.type === "thinking" && block.text) {
                              return (
                                <div className="thinking" key={index}>
                                  {block.text}
                                </div>
                              );
                            }
                            if (block.type === "toolCall") {
                              const tool = snap.items.find(
                                (candidate) => candidate.kind === "tool" && candidate.toolCallId === block.id,
                              );
                              return (
                                <ToolCard
                                  key={index}
                                  name={block.name}
                                  args={tool && tool.kind === "tool" ? tool.args : block.arguments}
                                  output={tool && tool.kind === "tool" ? tool.output : ""}
                                  status={tool && tool.kind === "tool" ? tool.status : "running"}
                                  durationMs={tool && tool.kind === "tool" ? tool.durationMs : undefined}
                                />
                              );
                            }
                            if (block.type === "text") {
                              return (
                                <div key={index}>
                                  <Markdown text={block.text} />
                                  {item.streaming && index === item.blocks.length - 1 && <span className="caret" />}
                                </div>
                              );
                            }
                            return null;
                          })}
                          {item.error && <div className="notice">{item.error}</div>}
                        </div>
                      );
                    }
                    if (item.kind === "tool") {
                      const covered = snap.items.some(
                        (candidate) =>
                          candidate.kind === "assistant" &&
                          candidate.blocks.some((block) => block.type === "toolCall" && block.id === item.toolCallId),
                      );
                      if (covered) return null;
                      return (
                        <ToolCard
                          key={item.id}
                          name={item.name}
                          args={item.args}
                          output={item.output}
                          status={item.status}
                          durationMs={item.durationMs}
                        />
                      );
                    }
                    return (
                      <div className="notice" key={item.id}>
                        {item.text}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {!snap.credentials.ready && (
              <div className="banner warn">
                <IconWarning />
                <div className="grow">
                  <h3>No pi credentials — demo engine is on</h3>
                  <p>
                    Sign in from pix: Settings → 账户 / 模型供应商. API key and OAuth both write
                    ~/.pi/agent/auth.json. Threads still work offline from a recorded event stream.
                  </p>
                </div>
                <button className="btn primary" onClick={() => setPage("settings")}>
                  Sign in
                </button>
              </div>
            )}

            {snap.approval && (
              <div className="approval">
                <h3>{snap.approval.title}</h3>
                <pre>{snap.approval.command || snap.approval.message}</pre>
                <div className="approval-actions">
                  <button className="btn" onClick={() => void bridge.respondApproval(snap.approval!.id, "deny")}>
                    Deny
                  </button>
                  <button className="btn primary" onClick={() => void bridge.respondApproval(snap.approval!.id, "allow")}>
                    Allow
                  </button>
                </div>
              </div>
            )}

            {snap.error && (
              <div className="banner">
                <IconWarning />
                <div className="grow">
                  <h3>Engine</h3>
                  <p>{snap.error}</p>
                </div>
                <button className="icon-btn" onClick={() => void bridge.refresh()}>
                  <IconClose />
                </button>
              </div>
            )}

            <div className="composer-wrap">
              <div className="composer">
                <textarea
                  rows={2}
                  placeholder="Ask pix to work in this folder…"
                  value={draft}
                  onChange={(event) => setDraft(event.target.value)}
                  onFocus={() => setOpenMenu(null)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" && !event.shiftKey) {
                      event.preventDefault();
                      void send(draft);
                    }
                  }}
                />
                <div className="composer-bar">
                  <button className="icon-btn" title="Attach is stubbed">
                    <IconPaperclip />
                  </button>
                  <div className="seg">
                    <button
                      className={snap.runMode === "local" ? "active" : ""}
                      onClick={() => void bridge.setRunMode("local")}
                    >
                      Local
                    </button>
                    <button
                      className={snap.runMode === "worktree" ? "active" : ""}
                      onClick={() => void bridge.setRunMode("worktree")}
                    >
                      Worktree
                    </button>
                  </div>
                  <div className="seg">
                    <button
                      className={snap.permission === "auto" ? "active" : ""}
                      onClick={() => void bridge.setPermission("auto")}
                    >
                      Auto
                    </button>
                    <button
                      className={snap.permission === "ask" ? "active" : ""}
                      onClick={() => void bridge.setPermission("ask")}
                    >
                      Ask
                    </button>
                  </div>
                  <div className="grow" />
                  <div className="composer-menus" ref={menusRef}>
                    {showEffortControl(snap.thinkingLevels ?? []) && (
                      <div className="menu">
                        <button
                          className="menu-btn"
                          type="button"
                          aria-haspopup="listbox"
                          aria-expanded={openMenu === "effort"}
                          aria-label={`Effort: ${snap.thinkingLevel}`}
                          title="Effort"
                          onClick={() => setOpenMenu((value) => (value === "effort" ? null : "effort"))}
                        >
                          {snap.thinkingLevel}
                          <IconChevron />
                        </button>
                        {openMenu === "effort" && (
                          <EffortMenu
                            levels={snap.thinkingLevels}
                            current={snap.thinkingLevel}
                            onClose={() => setOpenMenu(null)}
                            onSelect={(level) => {
                              setOpenMenu(null);
                              void bridge.setThinkingLevel(level);
                            }}
                          />
                        )}
                      </div>
                    )}
                    <div className="menu">
                      <button
                        className="menu-btn"
                        type="button"
                        aria-haspopup="listbox"
                        aria-expanded={openMenu === "model"}
                        aria-label={`Model: ${snap.model?.name ?? snap.model?.id ?? "Model"}`}
                        onClick={() => setOpenMenu((value) => (value === "model" ? null : "model"))}
                      >
                        {snap.model?.name ?? snap.model?.id ?? "Model"}
                        <IconChevron />
                      </button>
                      {openMenu === "model" && (
                        <ModelMenu
                          models={snap.models}
                          current={snap.model}
                          onClose={() => setOpenMenu(null)}
                          onSelect={(item) => {
                            setOpenMenu(null);
                            void bridge.setModel(item.provider, item.id);
                          }}
                        />
                      )}
                    </div>
                  </div>
                  {snap.streaming ? (
                    <button className="send" title="Stop" onClick={() => void bridge.abort()}>
                      <IconStop />
                    </button>
                  ) : (
                    <button className="send" title="Send" disabled={!draft.trim()} onClick={() => void send(draft)}>
                      <IconSend />
                    </button>
                  )}
                </div>
              </div>
            </div>
            <div className="status">
              <span>
                {snap.stats.branch ?? "no git"} · {snap.engine === "pi-rpc" ? "pi RPC" : "demo engine"}
                {snap.statusMessage ? ` · ${snap.statusMessage}` : ""}
              </span>
              <span>
                {formatTokens(snap.stats.tokens)} / {formatTokens(snap.stats.contextWindow)} tokens
                {snap.stats.percent != null ? ` · ${Math.round(snap.stats.percent)}%` : ""}
              </span>
            </div>
          </div>
        )}

        {review && page === "threads" && (
          <aside className="review">
            <div className="review-head">
              Review
              <span className="counts">{snap.diffs.length}</span>
            </div>
            <div className="review-body">
              {snap.diffs.length === 0 ? (
                <p className="notice">File diffs from pi edit/write tools land here.</p>
              ) : (
                snap.diffs.map((diff) => (
                  <article className="diff-file" key={diff.path}>
                    <h3>
                      <span>
                        <IconFile /> {diff.path}
                      </span>
                      <span className="counts">
                        +{diff.additions} −{diff.deletions}
                      </span>
                    </h3>
                    {diff.hunks.map((hunk, i) => (
                      <div className="diff-hunk" key={i}>
                        <div className="hunk-head">{hunk.header}</div>
                        {hunk.lines.map((line, j) => (
                          <div className={`diff-line ${line.type}`} key={j}>
                            <span className="ln">{line.oldNo ?? ""}</span>
                            <span className="ln">{line.newNo ?? ""}</span>
                            <span className="code">{line.text}</span>
                          </div>
                        ))}
                      </div>
                    ))}
                  </article>
                ))
              )}
            </div>
          </aside>
        )}

        {search && (
          <div className="search-overlay" onClick={() => setSearch(false)}>
            <div className="search-box" onClick={(event) => event.stopPropagation()}>
              <input
                autoFocus
                placeholder="Search threads"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
              {hits.map((thread) => (
                <button
                  key={thread.id}
                  className="search-hit"
                  onClick={() => {
                    setSearch(false);
                    setPage("threads");
                    void bridge.openThread(thread.id);
                  }}
                >
                  {thread.name}
                  <small>{thread.preview}</small>
                </button>
              ))}
            </div>
          </div>
        )}
      </section>
    </div>
  );

  async function send(text: string) {
    const value = text.trim();
    if (!value) return;
    setDraft("");
    setPage("threads");
    await bridge.sendPrompt(value, snap?.streaming ? { streamingBehavior: "steer" } : undefined);
  }
}

function currentProjectName(snap: AppSnapshot): string {
  return snap.projects.find((item) => item.id === snap.selectedProjectId)?.name ?? "pix";
}

function ToolCard({
  name,
  args,
  output,
  status,
  durationMs,
}: {
  name: string;
  args?: unknown;
  output: string;
  status: "running" | "done" | "error";
  durationMs?: number;
}) {
  return (
    <div className="tool-card">
      <div className="tool-head">
        {status === "done" ? <IconCheck /> : status === "error" ? <IconWarning /> : <span className="dot running" />}
        <strong>{name}</strong>
        <span>{toolSummary(args)}</span>
        {durationMs != null && <span>{durationMs}ms</span>}
      </div>
      {output && <div className="tool-body">{output}</div>}
    </div>
  );
}

function toolSummary(args: unknown): string {
  if (!args || typeof args !== "object") return "";
  const record = args as Record<string, unknown>;
  if (typeof record.command === "string") return record.command;
  if (typeof record.path === "string") return record.path;
  return "";
}

