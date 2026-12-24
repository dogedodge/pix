import { existsSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { resolvePiCli } from "../src/main/rpc-client";

describe("resolvePiCli", () => {
  const previous = process.env.PIX_PI_CLI;

  afterEach(() => {
    if (previous === undefined) delete process.env.PIX_PI_CLI;
    else process.env.PIX_PI_CLI = previous;
  });

  it("finds the installed pi CLI without resolving package.json", () => {
    delete process.env.PIX_PI_CLI;
    const cli = resolvePiCli();
    expect(existsSync(cli)).toBe(true);
    expect(cli).toMatch(/cli\.js$|rpc-entry\.js$/);
  });

  it("honors PIX_PI_CLI when the file exists", () => {
    const override = join(tmpdir(), `pix-pi-cli-${Date.now()}.js`);
    writeFileSync(override, "export {};\n");
    process.env.PIX_PI_CLI = override;
    expect(resolvePiCli()).toBe(override);
  });
});
