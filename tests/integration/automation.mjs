import { ConvexHttpClient } from "convex/browser";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { api } from "../../convex/_generated/api.js";
import assert from "node:assert/strict";
const config = JSON.parse(
  readFileSync(".convex/local/default/config.json", "utf8"),
);
assert.equal(config.ports.cloud, 3210);
function actor() {
  const c = new ConvexHttpClient("http://127.0.0.1:3210");
  c.setAdminAuth(config.adminKey, {
    issuer: "https://clerk.invalid",
    subject: randomUUID(),
  });
  return c;
}
const a = actor(),
  b = actor();
await Promise.all([a, b].map((c) => c.mutation(api.users.provision, {})));
const toolId = await a.mutation(api.tools.create, {
  name: "Automation test fixture",
  category: "other",
  condition: "good",
  shortDescription: "Local test only",
});
const day = new Date().toISOString().slice(0, 10);
const request = () =>
  b.mutation(api.loans.request, { toolId, startDate: day, endDate: day });
async function check(loanId, type) {
  for (let i = 0; i < 35; i++) {
    const events = await b.query(api.loans.activity, { loanId });
    const matches = events.filter((e) => e.type === type);
    if (matches.length === 1 && matches[0].state === "mock_recorded") {
      console.log(type, "one persisted mock receipt");
      return;
    }
    if (i === 34) throw Error(type + " " + matches.map((e) => e.state).join());
    await new Promise((r) => setTimeout(r, 1000));
  }
}
try {
  const loanId = await request();
  await check(loanId, "pending");
  await a.mutation(api.loans.approve, { loanId });
  await check(loanId, "approved");
  await a.mutation(api.loans.markReturned, { loanId });
  await check(loanId, "returned");
  const decline = await request();
  await a.mutation(api.loans.decline, { loanId: decline });
  await check(decline, "declined");
  const cancel = await request();
  await b.mutation(api.loans.cancel, { loanId: cancel });
  await check(cancel, "cancelled");
} finally {
  for (const loan of await a.query(api.loans.incomingRequests)) {
    if (loan.canReturn)
      await a.mutation(api.loans.markReturned, { loanId: loan.loanId });
    if (loan.status === "pending")
      await a.mutation(api.loans.decline, { loanId: loan.loanId });
  }
  await a.mutation(api.tools.archive, { toolId });
}
