import { httpRouter } from "convex/server";
import { httpAction } from "./_generated/server";
import { internal } from "./_generated/api";
import { verify } from "./lib/signing";
const router = httpRouter();
function reject(status: number) {
  return Response.json({ error: "rejected" }, { status });
}
for (const path of ["/automation/receipts", "/automation/overdue"]) {
  router.route({
    path,
    method: "POST",
    handler: httpAction(async (ctx, req) => {
      const secret = process.env.N8N_TO_CONVEX_HMAC_SECRET;
      if (!secret || secret.length < 32) return reject(503);
      try {
        const signed = await verify(req, path, secret);
        if (!signed) return reject(401);
        const data = JSON.parse(signed.text);
        if (!data || data.eventKey !== signed.key) return reject(400);
        if (path === "/automation/overdue") {
          if (
            signed.key !== "overdue-page" ||
            Object.keys(data).length !== 2 ||
            !(
              data.cursor === null ||
              (typeof data.cursor === "string" && data.cursor.length <= 4096)
            )
          )
            return reject(400);
          return Response.json(
            await ctx.runQuery(internal.receipts.page, { cursor: data.cursor }),
          );
        }
        if (
          Object.keys(data).sort().join() !==
            "correlationId,eventKey,eventType,loanRef,recipientRef" ||
          !Object.values(data).every(
            (x) => typeof x === "string" && x.length <= 160,
          )
        )
          return reject(400);
        const outcome = await ctx.runMutation(internal.receipts.accept, {
          ...data,
          requestId: signed.id,
        });
        return outcome === "conflict"
          ? reject(409)
          : Response.json({ outcome });
      } catch {
        return reject(400);
      }
    }),
  });
}
export default router;
