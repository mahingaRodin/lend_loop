import { v } from "convex/values";
import { internalMutation, internalAction } from "./_generated/server";
import { internal } from "./_generated/api";
import { sign } from "./lib/signing";
import { status } from "./schema";
const eventId = v.id("automationEvents");
const maxAttempts = 5;
const payload = v.object({
  eventKey: v.string(),
  eventType: status,
  loanRef: v.id("loans"),
  recipientRef: v.id("users"),
  correlationId: v.string(),
});
export const claim = internalMutation({
  args: { eventId },
  returns: v.union(v.null(), v.object({ attempt: v.number(), body: payload })),
  handler: async (ctx, { eventId }) => {
    const event = await ctx.db.get(eventId),
      now = Date.now();
    if (
      !event ||
      event.state === "recorded" ||
      event.state === "terminal" ||
      event.nextAttemptAt > now
    )
      return null;
    if (event.attempts >= maxAttempts) {
      await ctx.db.patch(eventId, {
        state: "terminal",
        errorCode: "RETRY_LIMIT",
        updatedAt: now,
        leaseUntil: undefined,
      });
      return null;
    }
    const attempt = event.attempts + 1;
    await ctx.db.patch(eventId, {
      state: "dispatching",
      attempts: attempt,
      nextAttemptAt: now + 60000,
      leaseUntil: now + 60000,
      updatedAt: now,
    });
    return {
      attempt,
      body: {
        loanRef: event.loanId,
        eventKey: event.eventKey,
        eventType: event.eventType,
        recipientRef: event.recipientId,
        correlationId: event.correlationId,
      },
    };
  },
});
export const finish = internalMutation({
  args: { eventId, attempt: v.number(), code: v.number() },
  returns: v.null(),
  handler: async (ctx, { eventId, attempt, code }) => {
    const event = await ctx.db.get(eventId);
    if (!event || event.state !== "dispatching" || event.attempts !== attempt)
      return null;
    const now = Date.now();
    const accepted = code >= 200 && code < 300;
    const temporary = code === 0 || code === 429 || code === 408 || code >= 500;
    const terminal =
      (!accepted && !temporary) || (!accepted && attempt >= maxAttempts);
    await ctx.db.patch(eventId, {
      state: terminal ? "terminal" : accepted ? "accepted" : "retryable",
      errorCode: accepted
        ? undefined
        : code === 0
          ? "TRANSPORT"
          : code === 1
            ? "CONFIG"
            : "HTTP_" + code,
      updatedAt: now,
      leaseUntil: undefined,
      nextAttemptAt:
        now +
        Math.round(30000 * 2 ** (attempt - 1) * (1 + Math.random() * 0.25)),
    });
    return null;
  },
});
export const dispatch = internalAction({
  args: { eventId },
  returns: v.null(),
  handler: async (ctx, { eventId }) => {
    const claimed = await ctx.runMutation(internal.automation.claim, {
      eventId,
    });
    if (!claimed) return null;
    let code = 1;
    const url = process.env.N8N_WEBHOOK_URL,
      secret = process.env.CONVEX_TO_N8N_HMAC_SECRET;
    const path = "/webhook/lendloop-events";
    if (
      url &&
      secret &&
      secret.length >= 32 &&
      /^(http:\/\/127\.0\.0\.1:5678|https:\/\/[a-zA-Z0-9.-]+)\/webhook\/lendloop-events$/.test(
        url,
      )
    ) {
      try {
        const body = JSON.stringify(claimed.body);
        const headers = await sign(path, body, claimed.body.eventKey, secret);
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 25000);
        try {
          code = (
            await fetch(url, {
              method: "POST",
              redirect: "manual",
              headers,
              body,
              signal: controller.signal,
            })
          ).status;
        } finally {
          clearTimeout(timer);
        }
      } catch {
        code = 0;
      }
    }
    await ctx.runMutation(internal.automation.finish, {
      eventId,
      attempt: claimed.attempt,
      code,
    });
    return null;
  },
});
export const recover = internalMutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const now = Date.now();
    for (const state of [
      "queued",
      "dispatching",
      "retryable",
      "accepted",
    ] as const) {
      const due = await ctx.db
        .query("automationEvents")
        .withIndex("by_due", (q) =>
          q.eq("state", state).lte("nextAttemptAt", now),
        )
        .take(10);
      for (const event of due)
        await ctx.scheduler.runAfter(0, internal.automation.dispatch, {
          eventId: event._id,
        });
    }
    const expired = await ctx.db
      .query("replayKeys")
      .withIndex("by_expiry", (q) => q.lt("expiresAt", now))
      .take(100);
    for (const row of expired) await ctx.db.delete(row._id);
    return null;
  },
});
export const retry = internalMutation({
  args: { eventId },
  returns: v.null(),
  handler: async (ctx, { eventId }) => {
    const event = await ctx.db.get(eventId);
    if (event?.state === "terminal") {
      await ctx.db.patch(eventId, {
        attempts: 0,
        nextAttemptAt: Date.now(),
        updatedAt: Date.now(),
        state: "queued",
        errorCode: undefined,
      });
      await ctx.scheduler.runAfter(0, internal.automation.dispatch, {
        eventId,
      });
    }
    return null;
  },
});
