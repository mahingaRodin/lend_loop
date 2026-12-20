import { observeDay } from "./calendar";
import { v } from "convex/values";
import {
  mutation,
  query,
  type QueryCtx,
  type MutationCtx,
} from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { category, condition, publicTool } from "./schema";
import { user, owned, deny } from "./lib/auth";
import { booking, listing, overdue, overlaps } from "./lib/domain";
const fields = {
  name: v.string(),
  category,
  condition,
  shortDescription: v.string(),
};
const toolId = v.id("tools");
export function approvals(ctx: QueryCtx, id: Id<"tools">) {
  return ctx.db
    .query("loans")
    .withIndex("by_tool_status", (q) =>
      q.eq("toolId", id).eq("status", "approved"),
    );
}
export async function available(
  ctx: QueryCtx,
  id: Id<"tools">,
  range: { startDate: string; endDate: string },
  now: number,
) {
  const earliest = await approvals(ctx, id).first();
  if (!earliest) return true;
  if (overdue(earliest, now)) return false;
  const last = await ctx.db
    .query("loans")
    .withIndex("by_tool_status", (q) =>
      q
        .eq("toolId", id)
        .eq("status", "approved")
        .lte("startDate", range.endDate),
    )
    .order("desc")
    .first();
  return !last || !overlaps(last, range);
}
export function today(now: number) {
  return new Date(now).toISOString().slice(0, 10);
}
function current(now: number) {
  return { startDate: today(now), endDate: today(now) };
}
export const listPublicAvailable = query({
  args: {},
  returns: v.array(publicTool),
  handler: async (ctx) => {
    await observeDay(ctx);
    const now = Date.now(),
      rows = [];
    const candidates = await ctx.db
      .query("tools")
      .withIndex("by_archive_category", (q) => q.eq("archivedAt", undefined))
      .take(200);
    for (const t of candidates) {
      if (await available(ctx, t._id, current(now), now))
        rows.push({ name: t.name, category: t.category });
      if (rows.length === 40) break;
    }
    return rows;
  },
});
export const listAvailableForMembers = query({
  args: {
    category: v.optional(category),
    dateRange: v.optional(
      v.object({ startDate: v.string(), endDate: v.string() }),
    ),
  },
  returns: v.array(
    v.object({
      ...fields,
      toolId,
      isMine: v.boolean(),
      trustedLender: v.boolean(),
      available: v.boolean(),
    }),
  ),
  handler: async (ctx, args) => {
    await observeDay(ctx);
    const actor = await user(ctx),
      now = Date.now(),
      r = args.dateRange;
    const range = r ? booking(r.startDate, r.endDate, now) : current(now);
    const tools = await ctx.db
      .query("tools")
      .withIndex("by_archive_category", (q) => {
        const active = q.eq("archivedAt", undefined);
        return args.category ? active.eq("category", args.category) : active;
      })
      .take(100);
    return Promise.all(
      tools.map(async (t) => ({
        ...listing(t),
        toolId: t._id,
        isMine: actor._id === t.ownerId,
        trustedLender: (await ctx.db.get(t.ownerId))?.trustedLender ?? false,
        available: await available(ctx, t._id, range, now),
      })),
    );
  },
});
export const myListings = query({
  args: {},
  returns: v.array(v.object({ ...fields, toolId, archived: v.boolean() })),
  handler: async (ctx) => {
    const actor = await user(ctx);
    return (
      await ctx.db
        .query("tools")
        .withIndex("by_owner", (q) => q.eq("ownerId", actor._id))
        .order("desc")
        .take(100)
    ).map((t) => ({
      ...listing(t),
      toolId: t._id,
      archived: t.archivedAt !== undefined,
    }));
  },
});
export const create = mutation({
  args: fields,
  returns: toolId,
  handler: async (ctx, args) => {
    const actor = await user(ctx),
      now = Date.now();
    return ctx.db.insert("tools", {
      ...listing(args),
      ownerId: actor._id,
      createdAt: now,
      updatedAt: now,
    });
  },
});
export const update = mutation({
  args: { toolId, ...fields },
  returns: v.null(),
  handler: async (ctx, args) => {
    const tool = await owned(ctx, args.toolId);
    if (tool.archivedAt !== undefined) deny("CONFLICT");
    await ctx.db.patch(tool._id, { ...listing(args), updatedAt: Date.now() });
    return null;
  },
});
export async function archiveTool(
  ctx: MutationCtx,
  tool: Doc<"tools">,
  actorId: Id<"users">,
) {
  if (tool.archivedAt !== undefined) return null;
  const timestamp = Date.now();
  await ctx.db.patch(tool._id, { archivedAt: timestamp, updatedAt: timestamp });
  await ctx.db.insert("auditEvents", {
    target: tool._id,
    actorId,
    timestamp,
    eventType: "archived",
    outcome: "applied",
  });
  return null;
}
export const archive = mutation({
  args: { toolId },
  returns: v.null(),
  handler: async (ctx, { toolId }) => {
    const tool = await owned(ctx, toolId);
    if (await approvals(ctx, toolId).first()) deny("CONFLICT");
    return archiveTool(ctx, tool, tool.ownerId);
  },
});
