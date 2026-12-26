import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";

const base = process.env.PIX_UI_URL ?? "http://127.0.0.1:5174";
const outDir = process.env.PIX_SCREENSHOT_DIR ?? new URL("../docs/screenshots/", import.meta.url).pathname;

await mkdir(outDir, { recursive: true });
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });

async function shot(path, url, height = 900) {
  await page.setViewportSize({ width: 1440, height });
  await page.goto(url, { waitUntil: "networkidle" });
  await page.waitForTimeout(400);
  await page.screenshot({ path, fullPage: false });
  console.log("wrote", path);
}

await shot(`${outDir}empty-state.png`, `${base}/?view=home&theme=light`);
await shot(`${outDir}thread-diff.png`, `${base}/?view=thread&theme=light`);
await shot(`${outDir}dark-mode.png`, `${base}/?view=thread&theme=dark`);
await shot(`${outDir}accounts.png`, `${base}/?view=accounts&theme=light`, 1100);
await shot(`${outDir}login-oauth.png`, `${base}/?view=login&theme=light`, 1100);
await shot(`${outDir}pi-config.png`, `${base}/?view=pi-config&theme=light`, 1100);

await page.goto(`${base}/?view=accounts&theme=light`, { waitUntil: "networkidle" });
await page.locator(".custom-provider").scrollIntoViewIfNeeded();
await page.waitForTimeout(200);
await page.screenshot({ path: `${outDir}custom-provider.png`, fullPage: false });
console.log("wrote", `${outDir}custom-provider.png`);

await page.goto(`${base}/?view=home&theme=light`, { waitUntil: "networkidle" });
await page.getByRole("button", { name: "Add a greet helper to src/hello.ts" }).click();
await page.waitForTimeout(2500);
await page.screenshot({ path: `${outDir}streaming-response.png`, fullPage: false });
console.log("wrote", `${outDir}streaming-response.png`);

await page.goto(`${base}/?view=home&theme=light`, { waitUntil: "networkidle" });
await page.getByRole("button", { name: /^Effort:/ }).click();
await page.waitForTimeout(200);
await page.screenshot({ path: `${outDir}effort-menu.png`, fullPage: false });
console.log("wrote", `${outDir}effort-menu.png`);

await page.goto(`${base}/?view=home&theme=light`, { waitUntil: "networkidle" });
await page.getByRole("button", { name: /^Model:/ }).click();
await page.waitForSelector(".model-menu");
await page.waitForTimeout(200);
await page.screenshot({ path: `${outDir}model-menu.png`, fullPage: false });
console.log("wrote", `${outDir}model-menu.png`);

await page.getByRole("searchbox", { name: "Search models" }).fill("gpt");
await page.waitForTimeout(200);
await page.screenshot({ path: `${outDir}model-menu-filtered.png`, fullPage: false });
console.log("wrote", `${outDir}model-menu-filtered.png`);

await page.getByRole("searchbox", { name: "Search models" }).fill("zzzz-no-model");
await page.waitForTimeout(200);
await page.screenshot({ path: `${outDir}model-menu-empty.png`, fullPage: false });
console.log("wrote", `${outDir}model-menu-empty.png`);

await browser.close();
