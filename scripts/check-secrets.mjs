import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
const paths = execFileSync(
  "git",
  ["ls-files", "-co", "--exclude-standard", "-z"],
  { encoding: "utf8" },
)
  .split("\0")
  .filter(Boolean);
const sensitive =
  /(^|\/)(\.env(?!\.example$)[^/]*|\.auth|\.convex|\.n8n)(\/|$)|\.(key|pem|p12)$/i;
const patterns = [
  /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/,
  /\bsk_(?:live|test)_[\w-]{16,}/,
  /\bgh[pousr]_[A-Za-z0-9]{30,}/,
  /^[ \t]*(?:N8N_ENCRYPTION_KEY|CLERK_SECRET_KEY|CONVEX_DEPLOY_KEY|(?:N8N_TO_CONVEX|CONVEX_TO_N8N)_HMAC_SECRET)[ \t]*=[ \t]*\S+/m,
];
for (const path of paths) {
  const content = readFileSync(path, "utf8");
  if (sensitive.test(path) || patterns.some((p) => p.test(content))) {
    console.error("Review possible secret in", path);
    process.exitCode = 1;
  }
}
if (!process.exitCode)
  console.log(
    "Secret pattern check passed for",
    paths.length,
    "Git-visible files",
  );
