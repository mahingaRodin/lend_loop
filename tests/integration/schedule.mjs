// Run only in the disposable container described in n8n/README.md.
import { readFileSync, writeFileSync } from "node:fs";
import { execFileSync, spawn } from "node:child_process";
import { createInterface } from "node:readline";
import assert from "node:assert/strict";

assert.equal(process.env.N8N_USER_FOLDER, "/tmp/lendloop-schedule");
assert.equal(process.env.CONVEX_HTTP_URL, "https://host.docker.internal:3443");
const workflow = JSON.parse(
  readFileSync("/imports/overdue-reminders.json", "utf8"),
);
const trigger = workflow.nodes.find(
  (node) => node.type === "n8n-nodes-base.scheduleTrigger",
);
assert.equal(workflow.settings.timezone, "UTC");
assert.deepEqual(trigger.parameters.rule.interval, [
  { field: "days", triggerAtHour: 9 },
]);
trigger.parameters.rule.interval = [{ field: "seconds", secondsInterval: 10 }];
delete workflow.settings.errorWorkflow;
writeFileSync("/tmp/schedule.json", JSON.stringify(workflow));
const options = { stdio: "ignore", timeout: 90000 };
execFileSync("n8n", ["import:workflow", "--input=/tmp/schedule.json"], options);
execFileSync("n8n", ["publish:workflow", "--id=" + workflow.id], options);
const server = spawn("n8n", ["start"], { stdio: ["ignore", "pipe", "ignore"] });
let passed = false;
const timer = setTimeout(() => server.kill("SIGTERM"), 120000);
const lines = createInterface({ input: server.stdout });
lines.on("line", (line) => {
  const match = line.match(/LendLoop reminder summary (\{.+\})/);
  if (!match) return;
  const { mode, created, duplicates, skipped } = JSON.parse(match[1]);
  if (mode !== "trigger") return;
  console.log("Automatic trigger completed", {
    mode,
    created,
    duplicates,
    skipped,
  });
  passed = true;
  server.kill("SIGTERM");
});
server.once("exit", () => {
  clearTimeout(timer);
  if (!passed) {
    console.error("No successful automatic trigger observed");
    process.exitCode = 1;
  }
});
