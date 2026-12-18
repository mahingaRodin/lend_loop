import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { parseEnv } from "node:util";
import { mac } from "../../n8n/nodes/LendLoop.node.js";
import assert from "node:assert/strict";
const keys = parseEnv(readFileSync("n8n/.env", "utf8"));
const loanRef = "b".repeat(32),
  eventKey = loanRef + ":pending";
const item = {
  eventKey,
  loanRef,
  recipientRef: "a".repeat(32),
  eventType: "pending",
  correlationId: eventKey,
};
const body = JSON.stringify(item);
for (const [path, origin, secret] of [
  [
    "/webhook/lendloop-events",
    "http://127.0.0.1:5678",
    keys.CONVEX_TO_N8N_HMAC_SECRET,
  ],
  [
    "/automation/receipts",
    "http://127.0.0.1:3211",
    keys.N8N_TO_CONVEX_HMAC_SECRET,
  ],
]) {
  async function send(mode) {
    const id = randomUUID(),
      time = String(
        Math.floor(Date.now() / 1000) +
          (mode === "stale" ? -400 : mode === "future" ? 400 : 0),
      );
    const signature = mac(
      mode === "wrong" ? "x".repeat(32) : secret,
      path,
      time,
      id,
      eventKey,
      Buffer.from(body),
    );
    const response = await fetch(origin + path, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(mode === "missing"
          ? {}
          : {
              "X-LendLoop-Version": "v1",
              "X-LendLoop-Timestamp": time,
              "X-LendLoop-Request-Id": id,
              "X-LendLoop-Event-Key": eventKey,
              "X-LendLoop-Signature": "sha256=" + signature.toString("hex"),
            }),
      },
      body: body + (mode === "tamper" ? " " : ""),
    });
    return response.status;
  }
  for (const mode of ["missing", "stale", "future", "wrong", "tamper"])
    assert.equal(await send(mode), 401, mode);
  console.log(path, "five invalid requests rejected");
  if (path.startsWith("/webhook")) {
    const status = await send("invalidTarget");
    assert.ok(status >= 500);
    console.log("Deliberate invalid target produced workflow failure", status);
  }
}
