import { ConvexHttpClient } from "convex/browser";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { parseEnv } from "node:util";
import { mac } from "../../n8n/nodes/LendLoop.node.js";
import assert from "node:assert/strict";
const client = new ConvexHttpClient("http://127.0.0.1:3210");
const { adminKey } = JSON.parse(
  readFileSync(".convex/local/default/config.json", "utf8"),
);
client.setAdminAuth(adminKey);
const { subject, loanId, toolId, recipient, count, other } = await client.query(
  "localFixture:inspect",
  {},
);
const key = parseEnv(
  readFileSync("n8n/.env", "utf8"),
).N8N_TO_CONVEX_HMAC_SECRET;
const eventKey =
  "overdue:" + loanId + ":" + new Date().toISOString().slice(0, 10);
async function post(recipientRef) {
  const path = "/automation/receipts";
  const body = JSON.stringify({
    eventKey,
    correlationId: eventKey,
    loanRef: loanId,
    recipientRef,
    eventType: "overdue",
  });
  const id = randomUUID(),
    time = String(Math.floor(Date.now() / 1000));
  const sig = mac(key, path, time, id, eventKey, Buffer.from(body)).toString(
    "hex",
  );
  const r = await fetch("http://127.0.0.1:3211" + path, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-LendLoop-Version": "v1",
      "X-LendLoop-Timestamp": time,
      "X-LendLoop-Request-Id": id,
      "X-LendLoop-Event-Key": eventKey,
      "X-LendLoop-Signature": "sha256=" + sig,
    },
    body,
  });
  return r.ok ? (await r.json()).outcome : r.status;
}
const outcomes = await Promise.all(
  Array.from({ length: 6 }, () => post(recipient)),
);
assert.equal(outcomes.filter((x) => x === "created").length, 1 - count);
assert.equal(outcomes.filter((x) => x === "duplicate").length, 5 + count);
assert.equal((await client.query("localFixture:inspect", {})).count, 1);
assert.equal(await post(other), 409);
client.setAdminAuth(adminKey, { issuer: "https://clerk.invalid", subject });
await client.mutation("loans:markReturned", { loanId });
await client.mutation("tools:archive", { toolId });
console.log(
  "Initial receipts",
  count,
  "six parallel callbacks, one persisted reminder, conflicting payload rejected, returned and archived",
);
