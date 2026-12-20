import { observeDay } from "./calendar";
import { internal } from "./_generated/api";
import { v } from "convex/values";
import {
  mutation,
  query,
  type MutationCtx,
  type QueryCtx,
} from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { status } from "./schema";
import { user, deny } from "./lib/auth";
import { booking, overdue } from "./lib/domain";
import { available, today } from "./tools";
const loanId = v.id("loans");
const dates = { startDate: v.string(), endDate: v.string() };
async function record(
  ctx: MutationCtx,
  id: Id<"loans">,
  actorId: Id<"users">,
  toolLabel: string,
) {
  const loan = (await ctx.db.get(id)) ?? deny();
  const { status: eventType, startDate, endDate, updatedAt: timestamp } = loan;
  const eventKey = id + ":" + eventType;
  await ctx.db.insert("auditEvents", {
    actorId,
    target: id,
    eventType,
    timestamp,
    outcome: "applied",
  });
  const eventId = await ctx.db.insert("automationEvents", {
    loanId: id,
    eventKey,
    eventType,
    recipientId:
      eventType === "pending" || eventType === "cancelled"
        ? loan.lenderId
        : loan.borrowerId,
    toolLabel,
    startDate,
    endDate,
    correlationId: eventKey,
    state: "queued",
    attempts: 0,
    nextAttemptAt: timestamp,
    createdAt: timestamp,
    updatedAt: timestamp,
  });
  await ctx.scheduler.runAfter(0, internal.automation.dispatch, {
    eventId,
  });
}
export const request = mutation({
  args: { toolId: v.id("tools"), ...dates },
  returns: loanId,
  handler: async (ctx, { toolId, startDate, endDate }) => {
    const borrowerId = (await user(ctx))._id,
      tool = await ctx.db.get(toolId),
      now = Date.now();
    if (!tool || tool.archivedAt !== undefined || tool.ownerId === borrowerId)
      deny();
    const range = booking(startDate, endDate, now);
    if (
      await ctx.db
        .query("loans")
        .withIndex("by_borrower_status", (q) =>
          q
            .eq("borrowerId", borrowerId)
            .eq("status", "pending")
            .eq("toolId", toolId)
            .eq("startDate", startDate)
            .eq("endDate", endDate),
        )
        .first()
    )
      deny("CONFLICT");
    const id = await ctx.db.insert("loans", {
      toolId,
      borrowerId,
      lenderId: tool.ownerId,
      ...range,
      status: "pending",
      createdAt: now,
      updatedAt: now,
    });
    await record(ctx, id, borrowerId, tool.name);
    return id;
  },
});
function transition(next: Exclude<Doc<"loans">["status"], "pending">) {
  return mutation({
    args: { loanId },
    returns: v.null(),
    handler: async (ctx, { loanId }) => {
      const actor = await user(ctx),
        loan = await ctx.db.get(loanId),
        now = Date.now();
      if (
        !loan ||
        actor._id !== (next === "cancelled" ? loan.borrowerId : loan.lenderId)
      )
        deny();
      if (loan.status !== (next === "returned" ? "approved" : "pending"))
        deny("INVALID_TRANSITION");
      const tool = (await ctx.db.get(loan.toolId)) ?? deny();
      if (
        next === "approved" &&
        (tool.archivedAt !== undefined ||
          loan.startDate < today(now) ||
          !(await available(ctx, tool._id, loan, now)))
      )
        deny("CONFLICT");
      if (next === "returned" && loan.startDate > today(now))
        deny("INVALID_TRANSITION");
      await ctx.db.patch(loanId, {
        status: next,
        updatedAt: now,
        ...(next === "returned" ? { returnedAt: now } : {}),
      });
      await record(ctx, loanId, actor._id, tool.name);
      return null;
    },
  });
}
export const approve = transition("approved");
export const decline = transition("declined");
export const cancel = transition("cancelled");
export const markReturned = transition("returned");
export const loanRows = v.array(
  v.object({
    loanId,
    toolName: v.string(),
    ...dates,
    status,
    overdue: v.boolean(),
    canReturn: v.boolean(),
    canApprove: v.boolean(),
  }),
);
export async function project(ctx: QueryCtx, rows: Doc<"loans">[]) {
  await observeDay(ctx);
  return Promise.all(
    rows.map(async (l) => {
      const tool = await ctx.db.get(l.toolId);
      const now = Date.now();
      return {
        canReturn: l.status === "approved" && l.startDate <= today(now),
        canApprove:
          l.status === "pending" &&
          !!tool &&
          tool.archivedAt === undefined &&
          l.startDate >= today(now) &&
          (await available(ctx, l.toolId, l, now)),
        loanId: l._id,
        toolName: tool?.name ?? "Archived tool",
        startDate: l.startDate,
        endDate: l.endDate,
        status: l.status,
        overdue: overdue(l, Date.now()),
      };
    }),
  );
}
function personal(incoming: boolean) {
  return query({
    args: {},
    returns: loanRows,
    handler: async (ctx) => {
      const id = (await user(ctx))._id;
      const loans = ctx.db.query("loans");
      const results = incoming
        ? loans.withIndex("by_lender_status", (q) => q.eq("lenderId", id))
        : loans.withIndex("by_borrower_status", (q) => q.eq("borrowerId", id));
      return project(ctx, await results.take(100));
    },
  });
}
export const myRequests = personal(false);
export const incomingRequests = personal(true);
export const activity = query({
  args: { loanId },
  returns: v.array(
    v.object({ type: v.string(), state: v.string(), timestamp: v.number() }),
  ),
  handler: async (ctx, { loanId }) => {
    const actor = await user(ctx),
      loan = await ctx.db.get(loanId);
    if (
      !loan ||
      (actor.role !== "admin" &&
        actor._id !== loan.lenderId &&
        actor._id !== loan.borrowerId)
    )
      deny();
    const events = await ctx.db
      .query("automationEvents")
      .withIndex("by_loan", (q) => q.eq("loanId", loanId))
      .order("desc")
      .take(20);
    const receipts = await ctx.db
      .query("notificationReceipts")
      .withIndex("by_loan", (q) => q.eq("loanId", loanId))
      .order("desc")
      .take(20);
    return [
      ...events
        .filter((e) => e.state !== "recorded")
        .map((e) => ({
          type: e.eventType,
          state: e.state,
          timestamp: e.updatedAt,
        })),
      ...receipts.map((r) => ({
        type: r.eventType,
        state: r.outcome,
        timestamp: r.recordedAt,
      })),
    ]
      .sort((a, b) => b.timestamp - a.timestamp)
      .slice(0, 20);
  },
});
