import { describe, expect, it } from "vitest";
import {
  clampThinkingLevel,
  filterModels,
  groupModelsByProvider,
  parseThinkingLevels,
  showEffortControl,
  thinkingLevelsForDemo,
} from "../src/shared/composer-menus";
import { DEMO_MODELS } from "../src/shared/demo";

describe("thinking levels", () => {
  it("parses unique known levels and falls back to off", () => {
    expect(parseThinkingLevels(["high", "off", "high", "nope"])).toEqual(["high", "off"]);
    expect(parseThinkingLevels(undefined)).toEqual(["off"]);
    expect(parseThinkingLevels({ levels: ["medium"] })).toEqual(["off"]);
  });

  it("derives demo levels from model reasoning and provider", () => {
    expect(thinkingLevelsForDemo()).toEqual(["off"]);
    expect(thinkingLevelsForDemo(DEMO_MODELS.find((item) => item.id === "pix-fast"))).toEqual(["off"]);
    expect(thinkingLevelsForDemo(DEMO_MODELS.find((item) => item.id === "pix-mock"))).toEqual([
      "off",
      "minimal",
      "low",
      "medium",
      "high",
    ]);
    expect(thinkingLevelsForDemo(DEMO_MODELS.find((item) => item.provider === "openai"))).toContain("max");
  });

  it("clamps unsupported levels and hides effort when only off", () => {
    expect(clampThinkingLevel("high", ["off"])).toBe("off");
    expect(clampThinkingLevel("xhigh", ["off", "minimal", "low", "medium", "high"])).toBe("medium");
    expect(clampThinkingLevel("low", ["off", "low", "high"])).toBe("low");
    expect(showEffortControl(["off"])).toBe(false);
    expect(showEffortControl(["off", "high"])).toBe(true);
  });
});

describe("model search", () => {
  it("matches name, id, and provider case-insensitively", () => {
    expect(filterModels(DEMO_MODELS, "GPT").map((item) => item.id)).toEqual(["gpt-5.4"]);
    expect(filterModels(DEMO_MODELS, "anthropic").map((item) => item.id)).toEqual(["claude-sonnet-4"]);
    expect(filterModels(DEMO_MODELS, "PIX-FAST").map((item) => item.id)).toEqual(["pix-fast"]);
    expect(filterModels(DEMO_MODELS, "nope")).toEqual([]);
    expect(filterModels(DEMO_MODELS, "  ").map((item) => item.id)).toEqual(DEMO_MODELS.map((item) => item.id));
  });

  it("groups filtered models by provider in first-seen order", () => {
    const groups = groupModelsByProvider(filterModels(DEMO_MODELS, "pix"));
    expect(groups).toEqual([
      {
        provider: "demo",
        models: DEMO_MODELS.filter((item) => item.provider === "demo"),
      },
    ]);
    expect(groupModelsByProvider(DEMO_MODELS).map((group) => group.provider)).toEqual([
      "demo",
      "anthropic",
      "openai",
    ]);
  });
});
