import { it, expect } from "vitest";
import { createRequire } from "node:module";
import { sign, verify } from "../../convex/lib/signing";
const { mac } = createRequire(import.meta.url)(
  "../../n8n/nodes/LendLoop.node.js",
);
const secret = "TEST-ONLY-NOT-FOR-DEPLOYMENT-00000",
  path = "/automation/receipts",
  key = "fixture:pending";
const raw = ' { "label": "Café 🔧" }\n';
it("uses identical HMAC bytes in Convex and the mounted n8n node", async () => {
  const headers = await sign(path, raw, key, secret);
  const digest = mac(
    secret,
    path,
    headers["X-LendLoop-Timestamp"],
    headers["X-LendLoop-Request-Id"],
    key,
    Buffer.from(raw),
  );
  expect(headers["X-LendLoop-Signature"]).toBe(
    "sha256=" + digest.toString("hex"),
  );
  const request = (
    body: string,
    patch: Record<string, string> = {},
    route = path,
    method = "POST",
  ) =>
    new Request("https://example.invalid" + route, {
      method,
      body,
      headers: { ...headers, ...patch },
    });
  expect((await verify(request(raw), path, secret))?.text).toBe(raw);
  for (const req of [
    request(raw.trim()),
    request(raw, { "X-LendLoop-Event-Key": "changed" }),
    request(raw, {}, "/other"),
    request(raw, {}, path, "PUT"),
    request(raw, {}, path + "?query=1"),
    request(raw, { "Content-Type": "text/plain" }),
    request("x".repeat(16385)),
  ]) {
    expect(await verify(req, path, secret)).toBeNull();
  }
});
