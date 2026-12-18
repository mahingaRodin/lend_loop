import { ConvexError } from "convex/values";
import type { QueryCtx } from "../_generated/server";
import type { Id } from "../_generated/dataModel";
export function deny(code = "FORBIDDEN"): never {
  throw new ConvexError(code);
}
export async function identity(ctx: QueryCtx) {
  const id = await ctx.auth.getUserIdentity();
  return id?.tokenIdentifier || deny("UNAUTHENTICATED");
}
export function lookup(ctx: QueryCtx, key: string) {
  return ctx.db
    .query("users")
    .withIndex("by_identity", (q) => q.eq("tokenIdentifier", key))
    .unique();
}
export async function user(ctx: QueryCtx) {
  return (await lookup(ctx, await identity(ctx))) ?? deny("UNPROVISIONED");
}
export async function admin(ctx: QueryCtx) {
  const actor = await user(ctx);
  if (actor.role !== "admin") deny();
  return actor;
}
export async function owned(ctx: QueryCtx, id: Id<"tools">) {
  const actor = await user(ctx),
    tool = await ctx.db.get(id);
  if (!tool || tool.ownerId !== actor._id) deny();
  return tool;
}
