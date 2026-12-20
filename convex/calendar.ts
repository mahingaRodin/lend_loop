import { v } from "convex/values";
import { internalMutation, type QueryCtx } from "./_generated/server";

// Clock reads alone don't invalidate an open Convex subscription.
export async function observeDay(ctx: QueryCtx) {
  await ctx.db.query("calendar").first();
}
export const refresh = internalMutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const row = await ctx.db.query("calendar").first();
    const utcDay = Math.floor(Date.now() / 86400000);
    if (!row) await ctx.db.insert("calendar", { utcDay });
    else if (row.utcDay !== utcDay) await ctx.db.patch(row._id, { utcDay });
    return null;
  },
});
