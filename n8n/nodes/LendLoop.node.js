const crypto = require("node:crypto");
const https = require("node:https");
const fs = require("node:fs");
const path = "/webhook/lendloop-events";
function mac(secret, route, time, id, key, raw) {
  if (!secret || secret.length < 32) throw Error("CONFIG");
  return crypto
    .createHmac("sha256", secret)
    .update(["v1", "POST", route, time, id, key, ""].join("\n"))
    .update(raw)
    .digest();
}
function authenticate(raw, headers, secret) {
  const h = (name) => headers["x-lendloop-" + name] || "";
  const time = h("timestamp"),
    id = h("request-id"),
    key = h("event-key"),
    sig = h("signature");
  if (
    !Buffer.isBuffer(raw) ||
    raw.length > 16384 ||
    h("version") !== "v1" ||
    !/^application\/json(;\s*charset=utf-8)?$/i.test(headers["content-type"]) ||
    !/^\d{10}$/.test(time) ||
    Math.abs(Math.floor(Date.now() / 1000) - Number(time)) > 300 ||
    !/^[-0-9a-f]{36}$/.test(id) ||
    !/^[-a-zA-Z0-9:_]{1,160}$/.test(key) ||
    !/^sha256=[0-9a-f]{64}$/.test(sig)
  )
    return null;
  if (
    !crypto.timingSafeEqual(
      mac(secret, path, time, id, key, raw),
      Buffer.from(sig.slice(7), "hex"),
    )
  )
    return null;
  const data = JSON.parse(new TextDecoder("utf8", { fatal: true }).decode(raw));
  if (
    Object.keys(data).sort().join() !==
      "correlationId,eventKey,eventType,loanRef,recipientRef" ||
    !["pending", "approved", "declined", "cancelled", "returned"].includes(
      data.eventType,
    ) ||
    data.eventKey !== key ||
    data.correlationId !== key ||
    key !== data.loanRef + ":" + data.eventType ||
    ![data.loanRef, data.recipientRef].every(
      (x) => typeof x === "string" && /^[a-z0-9]{10,64}$/.test(x),
    )
  )
    return null;
  return data;
}
async function call(route, data) {
  const origin = process.env.CONVEX_HTTP_URL;
  if (
    !/^https:\/\/(host\.docker\.internal:3443|[a-z0-9-]+\.convex\.site)$/.test(
      origin,
    )
  )
    throw Error("CONFIG");
  const raw = Buffer.from(JSON.stringify(data));
  for (let attempt = 0; attempt < 3; attempt++) {
    const time = String(Math.floor(Date.now() / 1000)),
      id = crypto.randomUUID();
    const signature = mac(
      process.env.N8N_TO_CONVEX_HMAC_SECRET,
      route,
      time,
      id,
      data.eventKey,
      raw,
    );
    const result = await new Promise((resolve) => {
      const req = https.request(
        origin + route,
        {
          method: "POST",
          ca: origin.endsWith(":3443")
            ? fs.readFileSync("/opt/local.pem")
            : undefined,
          headers: {
            "Content-Type": "application/json",
            "X-LendLoop-Version": "v1",
            "X-LendLoop-Timestamp": time,
            "X-LendLoop-Request-Id": id,
            "X-LendLoop-Event-Key": data.eventKey,
            "X-LendLoop-Signature": "sha256=" + signature.toString("hex"),
          },
          timeout: 6000,
        },
        (res) => {
          let body = "";
          res.on("data", (chunk) => {
            body += chunk;
            if (body.length > 65536) req.destroy();
          });
          res.on("error", () => resolve({ code: 503 }));
          res.on("end", () => resolve({ code: res.statusCode, body }));
        },
      );
      req.on("timeout", () => req.destroy());
      req.on("error", () => resolve({ code: 503 }));
      req.end(raw);
    });
    if (result.code === 200) return JSON.parse(result.body);
    if (result.code < 500 && result.code !== 429)
      throw Error("CALLBACK_REJECTED");
    if (attempt < 2)
      await new Promise((r) => setTimeout(r, 250 * 2 ** attempt));
  }
  throw Error("CALLBACK_UNAVAILABLE");
}
async function deliver(data) {
  const { outcome } = await call("/automation/receipts", data);
  if (!["created", "duplicate", "skipped"].includes(outcome))
    throw Error("INVALID_RECEIPT");
  if (outcome === "created")
    console.log("LendLoop mock recorded", data.correlationId);
  return outcome;
}
class LendLoop {
  description = {
    displayName: "LendLoop",
    name: "lendLoop",
    group: ["transform"],
    version: 1,
    description: "Signed local lending operations",
    defaults: { name: "LendLoop" },
    inputs: ["main"],
    outputs: ["main"],
    properties: [
      {
        displayName: "Operation",
        name: "operation",
        type: "options",
        options: ["notify", "daily", "failure"].map((value) => ({
          name: value,
          value,
        })),
        default: "notify",
      },
    ],
  };
  async execute() {
    const op = this.getNodeParameter("operation", 0);
    const input = this.getInputData()[0].json;
    const output = (json) => [[{ json }]];
    if (op === "failure") {
      const report = {
        workflow: input.workflow?.name,
        execution: String(input.execution?.id ?? "unknown"),
        outcome: "failed",
        classification: "WORKFLOW_FAILURE",
        timestamp: new Date().toISOString(),
      };
      console.error("LendLoop failure", JSON.stringify(report));
      return output(report);
    }
    if (op === "notify") {
      let data;
      try {
        if (Object.keys(input.query ?? {}).length) return output({ code: 400 });
        const raw = await this.helpers.getBinaryDataBuffer(0, "data");
        data = authenticate(
          raw,
          input.headers,
          process.env.CONVEX_TO_N8N_HMAC_SECRET,
        );
      } catch {
        return output({ code: 400 });
      }
      if (!data) return output({ code: 401 });
      return output({ code: 200, outcome: await deliver(data) });
    }
    let cursor = null,
      created = 0,
      duplicates = 0,
      skipped = 0;
    for (let page = 0; page < 50; page++) {
      const response = await call("/automation/overdue", {
        eventKey: "overdue-page",
        cursor,
      });
      for (const item of response.items) {
        const outcome = await deliver(item);
        if (outcome === "created") created++;
        else if (outcome === "duplicate") duplicates++;
        else skipped++;
      }
      if (!response.cursor) {
        const summary = { created, duplicates, skipped };
        console.log(
          "LendLoop reminder summary",
          JSON.stringify({ mode: this.getMode(), ...summary }),
        );
        return output(summary);
      }
      if (cursor === response.cursor) throw Error("CURSOR_STALLED");
      cursor = response.cursor;
    }
    throw Error("PAGE_LIMIT");
  }
}
module.exports = { LendLoop, mac, authenticate };
