// Run against a production build and isolated local Convex only.
import { chromium, expect } from "@playwright/test";
import { spawn } from "node:child_process";
import { ConvexHttpClient } from "convex/browser";
import { readFileSync } from "node:fs";
import { api } from "../../convex/_generated/api.js";
import { randomUUID } from "node:crypto";
const { adminKey, ports } = JSON.parse(
  readFileSync(".convex/local/default/config.json", "utf8"),
);
expect(ports.cloud).toBe(3210);
const local = new ConvexHttpClient("http://127.0.0.1:3210");
local.setAdminAuth(adminKey, {
  issuer: "https://clerk.invalid",
  subject: randomUUID(),
});
const server = spawn(
  process.execPath,
  ["node_modules/next/dist/bin/next", "start", "-H", "127.0.0.1", "-p", "4353"],
  { windowsHide: true },
);
const origin = "http://127.0.0.1:4353";
let browser, toolId;
try {
  browser = await chromium.launch({
    channel: process.env.BROWSER_CHANNEL || "chrome",
  });
  await expect
    .poll(
      async () =>
        fetch(origin)
          .then((r) => r.status)
          .catch(() => 0),
      { timeout: 20000 },
    )
    .toBe(200);
  await local.mutation(api.users.provision, {});
  const name = "Browser fixture " + randomUUID().slice(0, 6);
  const secret = "Private fixture " + randomUUID();
  toolId = await local.mutation(api.tools.create, {
    name,
    shortDescription: secret,
    category: "hand_tools",
    condition: "good",
  });
  const page = await browser.newPage();
  const frames = [];
  page.on("websocket", (ws) =>
    ws.on("framereceived", (e) => frames.push(e.payload.toString())),
  );
  const response = await page.goto(origin);
  const html = await response.text();
  const headers = response.headers();
  const policy = headers["content-security-policy"];
  expect(policy).toContain("frame-ancestors 'none'");
  expect(policy).not.toContain("unsafe-eval");
  expect(headers["x-content-type-options"]).toBe("nosniff");
  expect(headers["permissions-policy"]).toContain("camera=()");
  expect(headers["referrer-policy"]).toBe("strict-origin-when-cross-origin");
  expect(headers["cache-control"]).toContain("no-store");
  const nonce = policy.match(/'nonce-([^']+)'/)?.[1];
  expect(nonce).toBeTruthy();
  expect(html.includes('nonce="' + nonce + '"')).toBe(true);
  const repeat = await fetch(origin);
  expect(repeat.headers.get("content-security-policy")).not.toContain(nonce);
  for (const path of [
    "/tools",
    "/admin",
    "/my-requests",
    "/my-listings",
    "/incoming-requests",
  ]) {
    const denied = await fetch(origin + path, { redirect: "manual" });
    expect([301, 302, 303, 307, 308, 401, 404, 503]).toContain(denied.status);
    expect(denied.headers.get("cache-control")).toContain("no-store");
  }
  await expect(page.getByText(name)).toBeVisible({ timeout: 15000 });
  for (const width of [375, 768, 1440]) {
    await page.setViewportSize({ width, height: 850 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
    await page.screenshot({ path: "test-results/public-" + width + ".png" });
  }
  for (const value of [secret, toolId]) {
    expect(html.includes(value)).toBe(false);
    expect((await page.content()).includes(value)).toBe(false);
    expect(frames.some((f) => f.includes(value))).toBe(false);
  }
  const frame = frames.find((f) => f.includes(name));
  expect(frame).toBeDefined();
  const row = JSON.parse(frame)
    .modifications.flatMap((x) => x.value ?? [])
    .find((x) => x.name === name);
  expect(row).toEqual({ name, category: "hand_tools" });
  await local.mutation(api.tools.archive, { toolId });
  toolId = undefined;
  await expect(page.getByText(name)).toHaveCount(0);
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  await expect(
    page.getByRole("link", { name: "Sign in to lend or borrow" }),
  ).toBeFocused();
  await page.keyboard.press("Enter");
  await page.waitForURL("**/sign-in");
  console.log(
    "Public catalogue, live removal, exact socket row, HTML privacy, keyboard CTA and 3 widths passed.",
  );
} finally {
  server.kill();
  await browser?.close();
  if (toolId) await local.mutation(api.tools.archive, { toolId });
}
