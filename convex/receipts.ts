import { v } from "convex/values";
import { internalMutation, internalQuery } from "./_generated/server";
import { status } from "./schema";
import { overdue } from "./lib/domain";
import { today } from "./tools";
const fields = {
  eventKey: v.string(),
  loanRef: v.id("loans"),
  recipientRef: v.id("users"),
  correlationId: v.string(),
  eventType: v.union(status, v.literal("overdue")),
};
function reminder(loanRef: string, now: number) {
  return "overdue:" + loanRef + ":" + today(now);
}
export const page = internalQuery({
  args: { cursor: v.union(v.string(), v.null()) },
  returns: v.object({
    items: v.array(v.object(fields)),
    cursor: v.union(v.string(), v.null()),
  }),
  handler: async (ctx, { cursor }) => {
    const now = Date.now();
    const result = await ctx.db
      .query("loans")
      .withIndex("by_status_deadline", (q) =>
        q.eq("status", "approved").lte("deadline", now),
      )
      .paginate({ cursor, numItems: 20 });
    return {
      cursor: result.isDone ? null : result.continueCursor,
      items: result.page.map((loan) => {
        const eventKey = reminder(loan._id, now);
        return {
          eventKey,
          loanRef: loan._id,
          recipientRef: loan.borrowerId,
          eventType: "overdue" as const,
          correlationId: eventKey,
        };
      }),
    };
  },
});
export const accept = internalMutation({
  args: { ...fields, requestId: v.string() },
  returns: v.string(),
  handler: async (ctx, data) => {
    const {
      requestId,
      eventKey,
      loanRef,
      recipientRef,
      eventType,
      correlationId,
    } = data;
    const now = Date.now();
    const fingerprint = JSON.stringify([
      eventKey,
      loanRef,
      recipientRef,
      eventType,
      correlationId,
    ]);
    const old = await ctx.db
      .query("notificationReceipts")
      .withIndex("by_key", (q) => q.eq("eventKey", eventKey))
      .unique();
    if (old) return old.fingerprint === fingerprint ? "duplicate" : "conflict";
    const seen = await ctx.db
      .query("replayKeys")
      .withIndex("by_request", (q) => q.eq("requestId", requestId))
      .first();
    if (seen) return "conflict";
    const loan = await ctx.db.get(loanRef);
    if (!loan || correlationId !== eventKey) return "conflict";
    if (eventType === "overdue") {
      if (
        loan.borrowerId !== recipientRef ||
        !eventKey.startsWith("overdue:" + loanRef + ":")
      )
        return "conflict";
      if (!overdue(loan, now) || eventKey !== reminder(loanRef, now))
        return "skipped";
    } else {
      const event = await ctx.db
        .query("automationEvents")
        .withIndex("by_key", (q) => q.eq("eventKey", eventKey))
        .unique();
      if (
        !event ||
        event.eventType !== eventType ||
        event.loanId !== loanRef ||
        event.recipientId !== recipientRef ||
        event.correlationId !== correlationId ||
        eventKey !== loanRef + ":" + eventType ||
        !event.attempts
      )
        return "conflict";
      await ctx.db.patch(event._id, {
        state: "recorded",
        updatedAt: now,
        errorCode: undefined,
        leaseUntil: undefined,
      });
    }
    await ctx.db.insert("replayKeys", { requestId, expiresAt: now + 610000 });
    await ctx.db.insert("notificationReceipts", {
      loanId: loanRef,
      recipientId: recipientRef,
      eventType,
      eventKey,
      correlationId,
      recordedAt: now,
      outcome: "mock_recorded",
      fingerprint,
      ...(eventType === "overdue" ? { reminderDate: today(now) } : {}),
    });
    return "created";
  },
});
