import next from "eslint-config-next/core-web-vitals";
import ts from "eslint-config-next/typescript";
import { defineConfig, globalIgnores } from "eslint/config";
export default defineConfig([
  ...next,
  ...ts,
  // The private n8n node is loaded as CommonJS by the pinned Docker runtime.
  {
    files: ["n8n/nodes/*.node.js"],
    rules: { "@typescript-eslint/no-require-imports": "off" },
  },
  globalIgnores(["convex/_generated/**", "coverage/**", ".convex/**"]),
]);
