import { mutation, internalMutation, query } from "./_generated/server";
import { v } from "convex/values";
import { identity, lookup, user, deny } from "./lib/auth";
export const provision = mutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const key = await identity(ctx);
    if (!(await lookup(ctx, key))) {
      const now = Date.now();
      await ctx.db.insert("users", {
        tokenIdentifier: key,
        role: "user",
        trustedLender: false,
        createdAt: now,
        updatedAt: now,
      });
    }
    return null;
  },
});
export const me = query({
  args: {},
  returns: v.object({ isAdmin: v.boolean() }),
  handler: async (ctx) => ({ isAdmin: (await user(ctx)).role === "admin" }),
});
export const bootstrap = internalMutation({
  args: { userId: v.id("users") },
  returns: v.null(),
  handler: async (ctx, { userId }) => {
    const account = await ctx.db.get(userId);
    if (!account) deny("NOT_FOUND");
    if (account.role !== "admin") {
      const timestamp = Date.now();
      await ctx.db.patch(userId, { role: "admin", updatedAt: timestamp });
      await ctx.db.insert("auditEvents", {
        actorId: userId,
        target: userId,
        eventType: "admin_granted",
        timestamp,
        outcome: "applied",
      });
    }
    return null;
  },
});
