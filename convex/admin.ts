import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { admin, deny } from "./lib/auth";
import { archiveTool } from "./tools";
import { loanRows, project } from "./loans";
import {
  paginationOptsValidator,
  paginationResultValidator,
} from "convex/server";
export const listLoans = query({
  args: { paginationOpts: paginationOptsValidator },
  returns: paginationResultValidator(loanRows.element),
  handler: async (ctx, { paginationOpts }) => {
    await admin(ctx);
    const result = await ctx.db
      .query("loans")
      .order("desc")
      .paginate({
        ...paginationOpts,
        numItems: Math.min(100, paginationOpts.numItems),
      });
    return { ...result, page: await project(ctx, result.page) };
  },
});
export const lenders = query({
  args: {},
  returns: v.array(
    v.object({
      toolId: v.id("tools"),
      name: v.string(),
      userId: v.id("users"),
      trusted: v.boolean(),
      archived: v.boolean(),
    }),
  ),
  handler: async (ctx) => {
    await admin(ctx);
    const tools = await ctx.db.query("tools").order("desc").take(100);
    return Promise.all(
      tools.map(async (t) => ({
        toolId: t._id,
        name: t.name,
        archived: t.archivedAt !== undefined,
        userId: t.ownerId,
        trusted: (await ctx.db.get(t.ownerId))?.trustedLender ?? false,
      })),
    );
  },
});
export const archiveListing = mutation({
  args: { toolId: v.id("tools") },
  returns: v.null(),
  handler: async (ctx, { toolId }) => {
    const actor = await admin(ctx);
    return archiveTool(ctx, (await ctx.db.get(toolId)) ?? deny(), actor._id);
  },
});
export const setTrustedLender = mutation({
  args: { userId: v.id("users"), trusted: v.boolean() },
  returns: v.null(),
  handler: async (ctx, { userId, trusted }) => {
    const actor = await admin(ctx),
      target = (await ctx.db.get(userId)) ?? deny();
    if (target.trustedLender !== trusted) {
      const timestamp = Date.now();
      await ctx.db.patch(userId, {
        trustedLender: trusted,
        updatedAt: timestamp,
      });
      await ctx.db.insert("auditEvents", {
        actorId: actor._id,
        target: userId,
        eventType: trusted ? "trust_granted" : "trust_revoked",
        timestamp,
        outcome: "applied",
      });
    }
    return null;
  },
});
