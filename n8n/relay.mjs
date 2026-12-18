// Local Docker Desktop TLS termination. Accept only the two signed routes.
import { createServer } from "node:https";
import { readFileSync } from "node:fs";
import { request } from "node:http";
const server = createServer(
  { key: readFileSync("n8n/local.key"), cert: readFileSync("n8n/local.pem") },
  async (req, res) => {
    if (
      req.method !== "POST" ||
      !["/automation/receipts", "/automation/overdue"].includes(req.url)
    ) {
      res.writeHead(404).end();
      return;
    }
    try {
      const chunks = [];
      let size = 0;
      for await (const chunk of req) {
        size += chunk.length;
        if (size > 16384) {
          res.writeHead(413).end();
          return;
        }
        chunks.push(chunk);
      }
      const headers = Object.fromEntries(
        Object.entries(req.headers).filter(
          ([key]) => key === "content-type" || key.startsWith("x-lendloop-"),
        ),
      );
      const proxy = request(
        {
          hostname: "127.0.0.1",
          port: 3211,
          path: req.url,
          method: "POST",
          headers,
          timeout: 7000,
        },
        (r) => {
          res.writeHead(r.statusCode, { "content-type": "application/json" });
          r.pipe(res);
        },
      );
      proxy.on("timeout", () => proxy.destroy());
      proxy.on("error", () => res.writeHead(502).end());
      proxy.end(Buffer.concat(chunks));
    } catch {
      res.writeHead(400).end();
    }
  },
);
server.listen(3443, "127.0.0.1", () => console.log("Local callback TLS ready"));
