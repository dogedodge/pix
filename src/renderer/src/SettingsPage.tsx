import { useMemo, useState } from "react";
import {
  CHAT_APIS,
  SETTING_FIELDS,
  coerceSetting,
  displaySetting,
  type SettingField,
} from "../../shared/settings-fields";
import { formatModelLines } from "../../shared/models-file";
import { getByPath } from "../../shared/json-path";
import type {
  AccountProvider,
  AppSnapshot,
  ConfigKind,
  ConfigScope,
  CustomProviderForm,
  PixBridge,
} from "../../shared/types";
import { IconCheck, IconClose, IconWarning } from "./icons";

type SettingsTab = "appearance" | "accounts" | "config";

export function SettingsPage({
  snap,
  bridge,
  initialTab,
}: {
  snap: AppSnapshot;
  bridge: PixBridge;
  initialTab?: SettingsTab;
}) {
  const [tab, setTab] = useState<SettingsTab>(initialTab ?? "accounts");
  return (
    <div className="settings">
      <h2>Settings</h2>
      <p>Sign in and edit pi’s files from pix. Credentials stay in ~/.pi/agent/auth.json; secrets are never shown back.</p>
      <div className="settings-tabs">
        {(
          [
            ["accounts", "账户 / 模型供应商"],
            ["config", "pi 配置"],
            ["appearance", "Appearance"],
          ] as const
        ).map(([id, label]) => (
          <button key={id} className={tab === id ? "active" : ""} onClick={() => setTab(id)}>
            {label}
          </button>
        ))}
      </div>
      {tab === "appearance" && <Appearance snap={snap} bridge={bridge} />}
      {tab === "accounts" && <AccountsPanel snap={snap} bridge={bridge} />}
      {tab === "config" && <ConfigPanel snap={snap} bridge={bridge} />}
    </div>
  );
}

function Appearance({ snap, bridge }: { snap: AppSnapshot; bridge: PixBridge }) {
  return (
    <>
      <div className="settings-row">
        <div>
          <strong>Appearance</strong>
          <p>Light, dark, or follow the OS. This is pix, not pi’s TUI theme.</p>
        </div>
        <div className="seg">
          {(["light", "dark", "system"] as const).map((item) => (
            <button key={item} className={snap.theme === item ? "active" : ""} onClick={() => void bridge.setTheme(item)}>
              {item}
            </button>
          ))}
        </div>
      </div>
      <div className="settings-row">
        <div>
          <strong>Engine</strong>
          <p>{snap.engine === "pi-rpc" ? "Live pi RPC subprocess" : "Recorded demo stream until a provider is signed in"}</p>
        </div>
        <span className="badge">{snap.engine}</span>
      </div>
    </>
  );
}

function AccountsPanel({ snap, bridge }: { snap: AppSnapshot; bridge: PixBridge }) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<"all" | "ready" | "oauth">("all");
  const [draftKeys, setDraftKeys] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [custom, setCustom] = useState<CustomProviderForm>({
    id: "",
    name: "",
    baseUrl: "https://api.example.com/v1",
    api: "openai-completions",
    apiKey: "",
    authHeader: true,
    modelsText: "my-model | My model",
  });

  const providers = useMemo(() => {
    const q = query.trim().toLowerCase();
    return snap.accounts.filter((item) => {
      if (filter === "ready" && !item.status.configured) return false;
      if (filter === "oauth" && !item.oauth) return false;
      if (!q) return true;
      return `${item.name} ${item.id}`.toLowerCase().includes(q);
    });
  }, [snap.accounts, query, filter]);

  async function run(label: string, work: () => Promise<void>): Promise<void> {
    setBusy(label);
    setMessage(null);
    try {
      await work();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="accounts">
      {!snap.credentials.ready && (
        <div className="banner warn">
          <IconWarning />
          <div className="grow">
            <h3>Sign in to a model provider</h3>
            <p>Pick a provider below. API keys stay on this machine. OAuth opens your browser; paste the callback if the redirect never returns.</p>
          </div>
        </div>
      )}
      {snap.login && snap.login.status !== "done" && snap.login.status !== "cancelled" && (
        <LoginCard snap={snap} bridge={bridge} busy={busy} onBusy={setBusy} onMessage={setMessage} />
      )}
      {message && <div className="notice">{message}</div>}
      <div className="accounts-toolbar">
        <input value={query} placeholder="Search providers" onChange={(event) => setQuery(event.target.value)} />
        <div className="seg">
          {(["all", "ready", "oauth"] as const).map((item) => (
            <button key={item} className={filter === item ? "active" : ""} onClick={() => setFilter(item)}>
              {item}
            </button>
          ))}
        </div>
      </div>
      <div className="provider-list">
        {providers.map((provider) => (
          <article className="provider-card" key={provider.id}>
            <div className="provider-head">
              <div>
                <strong>{provider.name}</strong>
                <span className="muted">{provider.id}</span>
              </div>
              <StatusBadge provider={provider} />
            </div>
            <p className="muted">
              {provider.oauth ? provider.oauthLabel || provider.oauthName || "OAuth" : null}
              {provider.oauth && provider.apiKeyLogin ? " · " : null}
              {provider.apiKeyLogin ? provider.apiKeyName || "API key" : null}
              {provider.custom ? " · custom (models.json)" : null}
            </p>
            {provider.apiKeyLogin && (
              <div className="key-row">
                <input
                  type="password"
                  autoComplete="off"
                  placeholder={provider.status.configured ? "New key (leave blank to keep)" : "API key"}
                  value={draftKeys[provider.id] ?? ""}
                  onChange={(event) => setDraftKeys((prev) => ({ ...prev, [provider.id]: event.target.value }))}
                />
                <button
                  className="btn primary"
                  disabled={busy !== null || !(draftKeys[provider.id] ?? "").trim()}
                  onClick={() =>
                    void run(`key:${provider.id}`, async () => {
                      await bridge.startLogin(provider.id, "api_key", draftKeys[provider.id]);
                      setDraftKeys((prev) => ({ ...prev, [provider.id]: "" }));
                    })
                  }
                >
                  Save key
                </button>
              </div>
            )}
            <div className="provider-actions">
              {provider.oauth && (
                <button
                  className="btn primary"
                  disabled={busy !== null}
                  onClick={() => void run(`oauth:${provider.id}`, () => bridge.startLogin(provider.id, "oauth"))}
                >
                  {provider.oauthLabel || "Sign in"}
                </button>
              )}
              {(provider.status.configured || provider.storedType) && (
                <button
                  className="btn"
                  disabled={busy !== null}
                  onClick={() => void run(`out:${provider.id}`, () => bridge.logoutProvider(provider.id))}
                >
                  Log out
                </button>
              )}
              {provider.custom && (
                <button
                  className="btn"
                  disabled={busy !== null}
                  onClick={() => void run(`rm:${provider.id}`, () => bridge.removeCustomProvider(provider.id))}
                >
                  Remove
                </button>
              )}
            </div>
          </article>
        ))}
      </div>
      <section className="custom-provider">
        <h3>Custom / third-party provider</h3>
        <p className="muted">Writes ~/.pi/agent/models.json. One model per line: id | name | api. Existing unknown fields are kept.</p>
        <div className="form-grid">
          <label>
            Id
            <input value={custom.id} onChange={(event) => setCustom({ ...custom, id: event.target.value })} />
          </label>
          <label>
            Name
            <input value={custom.name} onChange={(event) => setCustom({ ...custom, name: event.target.value })} />
          </label>
          <label className="wide">
            Base URL
            <input value={custom.baseUrl} onChange={(event) => setCustom({ ...custom, baseUrl: event.target.value })} />
          </label>
          <label>
            API
            <select value={custom.api} onChange={(event) => setCustom({ ...custom, api: event.target.value })}>
              {CHAT_APIS.map((api) => (
                <option key={api} value={api}>
                  {api}
                </option>
              ))}
            </select>
          </label>
          <label>
            API key
            <input
              type="password"
              autoComplete="off"
              placeholder="key, $ENV, or !command"
              value={custom.apiKey ?? ""}
              onChange={(event) => setCustom({ ...custom, apiKey: event.target.value })}
            />
          </label>
          <label className="check">
            <input
              type="checkbox"
              checked={custom.authHeader !== false}
              onChange={(event) => setCustom({ ...custom, authHeader: event.target.checked })}
            />
            Send Authorization header
          </label>
          <label className="wide">
            Models
            <textarea
              rows={3}
              value={custom.modelsText}
              onChange={(event) => setCustom({ ...custom, modelsText: event.target.value })}
            />
          </label>
        </div>
        <button
          className="btn primary"
          disabled={busy !== null}
          onClick={() =>
            void run("custom", async () => {
              await bridge.upsertCustomProvider(custom);
              setCustom({ ...custom, apiKey: "" });
            })
          }
        >
          Save provider
        </button>
        {snap.piConfig.models.length > 0 && (
          <ul className="plain">
            {snap.piConfig.models.map((item) => (
              <li key={item.id}>
                {item.name || item.id} · {item.baseUrl || "no URL"} · key {item.apiKeyHint || "none"}
                <button
                  className="linkish"
                  onClick={() =>
                    setCustom({
                      id: item.id,
                      name: item.name ?? item.id,
                      baseUrl: item.baseUrl ?? "",
                      api: item.api ?? "openai-completions",
                      apiKey: "",
                      authHeader: item.authHeader,
                      modelsText: formatModelLines(item.models),
                    })
                  }
                >
                  Edit
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function LoginCard({
  snap,
  bridge,
  busy,
  onBusy,
  onMessage,
}: {
  snap: AppSnapshot;
  bridge: PixBridge;
  busy: string | null;
  onBusy: (value: string | null) => void;
  onMessage: (value: string | null) => void;
}) {
  const login = snap.login!;
  const [answer, setAnswer] = useState("");
  const device = [...login.events].reverse().find((item) => item.type === "device_code");
  const authUrl = [...login.events].reverse().find((item) => item.type === "auth_url");
  return (
    <div className="login-card">
      <div className="provider-head">
        <strong>
          Signing in to {login.providerId} ({login.authType === "oauth" ? "OAuth" : "API key"})
        </strong>
        <button
          className="icon-btn"
          title="Cancel"
          onClick={() => {
            onBusy("cancel");
            void bridge.cancelLogin().finally(() => onBusy(null));
          }}
        >
          <IconClose />
        </button>
      </div>
      {login.events.map((event, index) => (
        <div key={index} className="login-event">
          {event.type === "progress" || event.type === "info" ? event.message : null}
          {event.type === "auth_url" ? (
            <button className="linkish" onClick={() => void bridge.openExternal(event.url)}>
              Open {event.url}
            </button>
          ) : null}
          {event.type === "device_code" ? (
            <div className="login-event">
              <span>
                Device code <code>{event.userCode}</code>
              </span>
              <button className="linkish" onClick={() => void navigator.clipboard.writeText(event.userCode)}>
                Copy
              </button>
              <button className="linkish" onClick={() => void bridge.openExternal(event.verificationUri)}>
                Open {event.verificationUri}
              </button>
            </div>
          ) : null}
        </div>
      ))}
      {authUrl && (
        <button className="btn" onClick={() => void bridge.openExternal(authUrl.url)}>
          Open browser
        </button>
      )}
      {device && (
        <button className="btn" onClick={() => void bridge.openExternal(device.verificationUri)}>
          Open device login
        </button>
      )}
      {login.prompt && (
        <div className="login-prompt">
          <p>{login.prompt.message}</p>
          {login.prompt.type === "select" ? (
            <div className="stack">
              {login.prompt.options.map((option) => (
                <button
                  key={option.id}
                  className="btn"
                  disabled={busy !== null}
                  onClick={() => {
                    onBusy("answer");
                    void bridge.answerLogin(option.id).finally(() => onBusy(null));
                  }}
                >
                  {option.label}
                  {option.description ? <small>{option.description}</small> : null}
                </button>
              ))}
            </div>
          ) : (
            <div className="key-row">
              <input
                type={login.prompt.type === "secret" ? "password" : "text"}
                autoComplete="off"
                placeholder={login.prompt.placeholder || (login.prompt.type === "manual_code" ? "Callback URL or code" : "")}
                value={answer}
                onChange={(event) => setAnswer(event.target.value)}
              />
              <button
                className="btn primary"
                disabled={busy !== null || !answer.trim()}
                onClick={() => {
                  onBusy("answer");
                  void bridge
                    .answerLogin(answer)
                    .then(() => setAnswer(""))
                    .catch((error: unknown) => onMessage(error instanceof Error ? error.message : String(error)))
                    .finally(() => onBusy(null));
                }}
              >
                Continue
              </button>
            </div>
          )}
        </div>
      )}
      {login.error && <p className="danger">{login.error}</p>}
    </div>
  );
}

function StatusBadge({ provider }: { provider: AccountProvider }) {
  if (provider.status.configured) {
    return (
      <span className="badge ok">
        <IconCheck /> {provider.status.source || "signed in"}
      </span>
    );
  }
  if (provider.storedType) return <span className="badge">stored {provider.storedType}</span>;
  return <span className="badge">not signed in</span>;
}

function ConfigPanel({ snap, bridge }: { snap: AppSnapshot; bridge: PixBridge }) {
  const [scope, setScope] = useState<ConfigScope>("user");
  const [pane, setPane] = useState<"settings" | "mcp" | "instructions" | "keybindings">("settings");
  const [showTerminal, setShowTerminal] = useState(false);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const settings = scope === "user" ? snap.piConfig.userSettings : snap.piConfig.projectSettings;
  const groups = useMemo(() => {
    const map = new Map<string, SettingField[]>();
    for (const field of SETTING_FIELDS) {
      if (field.terminalOnly && !showTerminal) continue;
      if (field.scope === "user" && scope === "project") continue;
      const list = map.get(field.group) ?? [];
      list.push(field);
      map.set(field.group, list);
    }
    return [...map.entries()];
  }, [scope, showTerminal]);

  async function saveField(field: SettingField, raw: string): Promise<void> {
    setError(null);
    try {
      const value = raw.trim() === "" ? undefined : coerceSetting(field, raw);
      await bridge.patchSetting(scope, field.path, value);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  async function saveText(kind: Exclude<ConfigKind, "settings" | "models">, text: string): Promise<void> {
    setError(null);
    try {
      await bridge.writeConfigText(kind, scope, text);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  return (
    <div className="config-panel">
      <div className="accounts-toolbar">
        <div className="seg">
          <button className={scope === "user" ? "active" : ""} onClick={() => setScope("user")}>
            User (~/.pi/agent)
          </button>
          <button className={scope === "project" ? "active" : ""} onClick={() => setScope("project")}>
            Project (.pi)
          </button>
        </div>
        <div className="seg">
          {(["settings", "mcp", "instructions", "keybindings"] as const).map((item) => (
            <button key={item} className={pane === item ? "active" : ""} onClick={() => setPane(item)}>
              {item}
            </button>
          ))}
        </div>
      </div>
      <p className="muted">
        {scope === "user" ? snap.piConfig.agentDir : snap.piConfig.projectDir}. Project settings override user settings.
        RPC restarts after a save so the running session picks them up.
      </p>
      {error && <div className="notice">{error}</div>}
      {snap.piConfig.errors.map((item) => (
        <div className="notice" key={item}>
          {item}
        </div>
      ))}
      {pane === "settings" && (
        <>
          <label className="check">
            <input type="checkbox" checked={showTerminal} onChange={(event) => setShowTerminal(event.target.checked)} />
            Show terminal-only settings
          </label>
          {groups.map(([group, fields]) => (
            <section key={group}>
              <h3>{group}</h3>
              {fields.map((field) => {
                const current = getByPath(settings, field.path);
                const draftKey = `${scope}:${field.path}`;
                const value = drafts[draftKey] ?? displaySetting(current);
                return (
                  <div className="settings-row wrap" key={field.path}>
                    <div>
                      <strong>{field.label}</strong>
                      <p>
                        {field.description}
                        {field.terminalOnly ? " Terminal-only." : ""}
                      </p>
                    </div>
                    <FieldControl
                      field={field}
                      value={value}
                      onChange={(next) => setDrafts((prev) => ({ ...prev, [draftKey]: next }))}
                      onCommit={(next) => void saveField(field, next)}
                    />
                  </div>
                );
              })}
            </section>
          ))}
        </>
      )}
      {pane === "mcp" && (
        <JsonEditor
          key={`${scope}-mcp`}
          label={`${scope} mcp.json`}
          value={scope === "user" ? snap.piConfig.userMcpText : snap.piConfig.projectMcpText}
          onSave={(text) => void saveText("mcp", text)}
        />
      )}
      {pane === "keybindings" && (
        <JsonEditor
          key="user-keybindings"
          label="User keybindings.json (TUI)"
          value={snap.piConfig.keybindingsText}
          disabled={scope === "project"}
          onSave={(text) => void saveText("keybindings", text)}
        />
      )}
      {pane === "instructions" && (
        <div className="stack">
          {scope === "user" && (
            <MarkdownEditor
              key="user-agents"
              label="AGENTS.md"
              value={snap.piConfig.userAgents}
              onSave={(text) => void saveText("agents", text)}
            />
          )}
          <MarkdownEditor
            key={`${scope}-system`}
            label="SYSTEM.md"
            value={scope === "user" ? snap.piConfig.userSystem : snap.piConfig.projectSystem}
            onSave={(text) => void saveText("system", text)}
          />
          <MarkdownEditor
            key={`${scope}-append`}
            label="APPEND_SYSTEM.md"
            value={scope === "user" ? snap.piConfig.userAppend : snap.piConfig.projectAppend}
            onSave={(text) => void saveText("appendSystem", text)}
          />
        </div>
      )}
    </div>
  );
}

function FieldControl({
  field,
  value,
  onChange,
  onCommit,
}: {
  field: SettingField;
  value: string;
  onChange: (value: string) => void;
  onCommit: (value: string) => void;
}) {
  if (field.kind === "boolean") {
    const next = value === "true" ? "false" : "true";
    return (
      <button
        className={`toggle ${value === "true" ? "on" : ""}`}
        onClick={() => {
          onChange(next);
          onCommit(next);
        }}
      >
        {value === "true" ? "On" : "Off"}
      </button>
    );
  }
  if (field.kind === "enum" && field.options) {
    return (
      <select
        value={value}
        onChange={(event) => {
          onChange(event.target.value);
          onCommit(event.target.value);
        }}
      >
        <option value="">(unset)</option>
        {field.options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    );
  }
  return (
    <div className="key-row">
      {field.kind === "json" ? (
        <textarea rows={3} value={value} onChange={(event) => onChange(event.target.value)} />
      ) : (
        <input value={value} onChange={(event) => onChange(event.target.value)} />
      )}
      <button className="btn" onClick={() => onCommit(value)}>
        Save
      </button>
    </div>
  );
}

function JsonEditor({
  label,
  value,
  onSave,
  disabled,
}: {
  label: string;
  value: string;
  onSave: (text: string) => void;
  disabled?: boolean;
}) {
  const [text, setText] = useState(value);
  return (
    <label className="wide">
      {label}
      <textarea rows={14} disabled={disabled} value={text} onChange={(event) => setText(event.target.value)} />
      <button className="btn primary" disabled={disabled} onClick={() => onSave(text)}>
        Save
      </button>
    </label>
  );
}

function MarkdownEditor({ label, value, onSave }: { label: string; value: string; onSave: (text: string) => void }) {
  const [text, setText] = useState(value);
  return (
    <label className="wide">
      {label}
      <textarea rows={10} value={text} onChange={(event) => setText(event.target.value)} />
      <button className="btn primary" onClick={() => onSave(text)}>
        Save
      </button>
    </label>
  );
}
