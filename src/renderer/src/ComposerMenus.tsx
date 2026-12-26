import { useEffect, useMemo, useRef, useState } from "react";
import { filterModels, groupModelsByProvider } from "../../shared/composer-menus";
import type { ModelInfo, ThinkingLevel } from "../../shared/types";
import { IconCheck, IconSearch } from "./icons";

export function ModelMenu({
  models,
  current,
  onSelect,
  onClose,
}: {
  models: ModelInfo[];
  current?: ModelInfo;
  onSelect: (model: ModelInfo) => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState("");
  const [highlightKey, setHighlightKey] = useState(() =>
    current ? `${current.provider}/${current.id}` : "",
  );
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const filtered = useMemo(() => filterModels(models, query), [models, query]);
  const groups = useMemo(() => groupModelsByProvider(filtered), [filtered]);
  const matchedIndex = filtered.findIndex((model) => `${model.provider}/${model.id}` === highlightKey);
  const highlight = matchedIndex >= 0 ? matchedIndex : 0;

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  useEffect(() => {
    const node = listRef.current?.querySelector(`[data-index="${highlight}"]`);
    if (node instanceof HTMLElement) node.scrollIntoView({ block: "nearest" });
  }, [highlight]);

  function move(delta: number): void {
    if (!filtered.length) return;
    const next = filtered[(highlight + delta + filtered.length) % filtered.length];
    if (next) setHighlightKey(`${next.provider}/${next.id}`);
  }

  function selectAt(index: number): void {
    const model = filtered[index];
    if (!model) return;
    onSelect(model);
  }

  return (
    <div
      className="menu-pop model-menu"
      role="listbox"
      aria-label="Models"
      onKeyDown={(event) => {
        if (event.key === "ArrowDown") {
          event.preventDefault();
          move(1);
        } else if (event.key === "ArrowUp") {
          event.preventDefault();
          move(-1);
        } else if (event.key === "Enter") {
          event.preventDefault();
          selectAt(highlight);
        } else if (event.key === "Escape") {
          event.preventDefault();
          onClose();
        }
      }}
    >
      <label className="menu-search-wrap">
        <IconSearch />
        <input
          ref={inputRef}
          className="menu-search"
          type="search"
          placeholder="Search models"
          value={query}
          aria-label="Search models"
          autoComplete="off"
          onChange={(event) => setQuery(event.target.value)}
        />
      </label>
      <div className="menu-list" ref={listRef}>
        {filtered.length === 0 ? (
          <div className="menu-empty">No matching models</div>
        ) : (
          groups.map((group) => (
            <div key={group.provider} className="menu-group">
              <div className="menu-group-label">{group.provider}</div>
              {group.models.map((item) => {
                const index = filtered.findIndex(
                  (model) => model.provider === item.provider && model.id === item.id,
                );
                const checked = item.provider === current?.provider && item.id === current?.id;
                return (
                  <button
                    key={`${item.provider}/${item.id}`}
                    type="button"
                    role="option"
                    data-index={index}
                    aria-selected={checked}
                    className={`menu-item${checked ? " checked" : ""}${index === highlight ? " hl" : ""}`}
                    onMouseEnter={() => setHighlightKey(`${item.provider}/${item.id}`)}
                    onClick={() => onSelect(item)}
                  >
                    <span>
                      {item.name ?? item.id}
                      <small>{item.id}</small>
                    </span>
                    {checked ? <IconCheck className="check" /> : null}
                  </button>
                );
              })}
            </div>
          ))
        )}
      </div>
    </div>
  );
}

export function EffortMenu({
  levels,
  current,
  onSelect,
  onClose,
}: {
  levels: ThinkingLevel[];
  current: ThinkingLevel;
  onSelect: (level: ThinkingLevel) => void;
  onClose: () => void;
}) {
  const [highlight, setHighlight] = useState(() => Math.max(0, levels.indexOf(current)));
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const node = listRef.current?.querySelector(`[data-index="${highlight}"]`);
    if (node instanceof HTMLElement) {
      node.focus();
      node.scrollIntoView({ block: "nearest" });
    }
  }, [highlight]);

  function move(delta: number): void {
    if (!levels.length) return;
    setHighlight((value) => (value + delta + levels.length) % levels.length);
  }

  return (
    <div
      className="menu-pop effort-menu"
      role="listbox"
      aria-label="Effort"
      onKeyDown={(event) => {
        if (event.key === "ArrowDown") {
          event.preventDefault();
          move(1);
        } else if (event.key === "ArrowUp") {
          event.preventDefault();
          move(-1);
        } else if (event.key === "Enter") {
          event.preventDefault();
          const level = levels[highlight];
          if (level) onSelect(level);
        } else if (event.key === "Escape") {
          event.preventDefault();
          onClose();
        }
      }}
    >
      <div className="menu-list" ref={listRef}>
        {levels.map((level, index) => {
          const checked = level === current;
          return (
            <button
              key={level}
              type="button"
              role="option"
              data-index={index}
              aria-selected={checked}
              className={`menu-item${checked ? " checked" : ""}${index === highlight ? " hl" : ""}`}
              onMouseEnter={() => setHighlight(index)}
              onClick={() => onSelect(level)}
            >
              <span>{level}</span>
              {checked ? <IconCheck className="check" /> : null}
            </button>
          );
        })}
      </div>
    </div>
  );
}
