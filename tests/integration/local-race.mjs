// Run only on an isolated local Convex instance. Uses operator impersonation, never Clerk.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { ConvexHttpClient } from "convex/browser";
import { api } from "../../convex/_generated/api.js";
const { ports, adminKey } = JSON.parse(
  readFileSync(".convex/local/default/config.json", "utf8"),
);
assert.equal(ports.cloud, 3210);
const run = randomUUID();
function client(subject) {
  const c = new ConvexHttpClient("http://127.0.0.1:3210");
  c.setAdminAuth(adminKey, {
    issuer: "https://clerk.invalid",
    subject: run + subject,
  });
  return c;
}
async function race() {
  const [a, b, c, other] = ["owner", "b", "c", "owner"].map(client);
  await Promise.all(
    [a, b, c, other].map((x) => x.mutation(api.users.provision, {})),
  );
  const toolId = await a.mutation(api.tools.create, {
    name: "Local race fixture",
    shortDescription: "Test only",
    condition: "good",
    category: "other",
  });
  const date = new Date().toISOString().slice(0, 10);
  const ids = await Promise.all(
    [b, c].map((x) =>
      x.mutation(api.loans.request, { toolId, startDate: date, endDate: date }),
    ),
  );
  const results = await Promise.allSettled(
    ids.map((loanId, i) =>
      [a, other][i].mutation(api.loans.approve, { loanId }),
    ),
  );
  const winner = results.findIndex((r) => r.status === "fulfilled");
  assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
  assert.equal(results[1 - winner].reason.data, "CONFLICT");
  const rows = await a.query(api.loans.incomingRequests, {});
  assert.equal(rows.length, 2);
  assert.equal(rows.filter((r) => r.status === "approved").length, 1);
  const events = await Promise.all(
    ids.map((loanId) => a.query(api.loans.activity, { loanId })),
  );
  assert.equal(events.flat().filter((e) => e.type === "approved").length, 1);
  await a.mutation(api.loans.markReturned, { loanId: ids[winner] });
  await a.mutation(api.loans.decline, { loanId: ids[1 - winner] });
  await a.mutation(api.tools.archive, { toolId });
  console.log(
    "Local race passed: one approval, one conflict, one approval event. Fixture returned and archived.",
  );
}
race().catch((error) => {
  console.error(
    "Race failed",
    error.code ?? error.name,
    error.data === "CONFLICT" ? "CONFLICT" : "",
    error.stack
      ?.split("\n")
      .find((s) => s.includes("local-race.mjs") && s.trim().startsWith("at ")),
  );
  process.exitCode = 1;
});
