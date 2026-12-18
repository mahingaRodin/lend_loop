import { convexTest } from "convex-test";
import { expect, it, vi, afterEach } from "vitest";
import { internal } from "../../convex/_generated/api";
import schema from "../../convex/schema";
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
async function setup() {
  vi.useFakeTimers();
  const t = convexTest(schema, import.meta.glob("../../convex/**/*.ts"));
  const eventId = await t.run(async (ctx) => {
    const now = Date.now(),
      times = { createdAt: now, updatedAt: now };
    const recipientId = await ctx.db.insert("users", {
      tokenIdentifier: "fixture",
      trustedLender: false,
      role: "user",
      ...times,
    });
    const borrowerId = await ctx.db.insert("users", {
      tokenIdentifier: "second",
      trustedLender: false,
      role: "user",
      ...times,
    });
    const toolId = await ctx.db.insert("tools", {
      ownerId: recipientId,
      name: "Saw",
      category: "other",
      condition: "good",
      shortDescription: "Saw",
      ...times,
    });
    const dates = { startDate: "2020-01-01", endDate: "2020-01-01" };
    const loanId = await ctx.db.insert("loans", {
      toolId,
      lenderId: recipientId,
      borrowerId,
      status: "pending",
      ...dates,
      deadline: Date.UTC(2020, 0, 2),
      ...times,
    });
    const eventKey = loanId + ":pending";
    return ctx.db.insert("automationEvents", {
      loanId,
      eventKey,
      recipientId,
      correlationId: eventKey,
      toolLabel: "Saw",
      eventType: "pending",
      state: "queued",
      attempts: 0,
      nextAttemptAt: now,
      ...times,
      ...dates,
    });
  });
  return { t, eventId, read: () => t.run((ctx) => ctx.db.get(eventId)) };
}
it.each([
  [0, "retryable"],
  [429, "retryable"],
  [503, "retryable"],
  [401, "terminal"],
  [202, "accepted"],
])("classifies response %s", async (code, state) => {
  const { t, eventId, read } = await setup();
  vi.stubEnv("CONVEX_TO_N8N_HMAC_SECRET", "x".repeat(32));
  vi.stubEnv(
    "N8N_WEBHOOK_URL",
    "http://127.0.0.1:5678/webhook/lendloop-events",
  );
  const send = vi.fn(async () => {
    if (!code) throw Error("offline");
    return new Response(null, { status: Number(code) });
  });
  vi.stubGlobal("fetch", send);
  await t.action(internal.automation.dispatch, { eventId });
  expect(send).toHaveBeenCalledOnce();
  expect(await read()).toMatchObject({ state, attempts: 1 });
});
it("recovers abandoned leases and stops at the retry budget", async () => {
  const { t, eventId, read } = await setup();
  for (let attempt = 1; attempt <= 5; attempt++) {
    expect(
      (await t.mutation(internal.automation.claim, { eventId }))?.attempt,
    ).toBe(attempt);
    expect(await t.mutation(internal.automation.claim, { eventId })).toBeNull();
    vi.advanceTimersByTime(61000);
  }
  expect(await t.mutation(internal.automation.claim, { eventId })).toBeNull();
  expect((await read())?.state).toBe("terminal");
});
it("preserves the receipt when an acknowledgment is lost", async () => {
  const { t, eventId, read } = await setup();
  const claimed = await t.mutation(internal.automation.claim, { eventId });
  const data = { ...claimed!.body, requestId: "fixture" };
  expect(await t.mutation(internal.receipts.accept, data)).toBe("created");
  await t.mutation(internal.automation.finish, {
    eventId,
    attempt: 1,
    code: 0,
  });
  expect((await read())?.state).toBe("recorded");
  expect(await t.mutation(internal.receipts.accept, data)).toBe("duplicate");
  expect(
    await t.mutation(internal.receipts.accept, {
      ...data,
      correlationId: "changed",
    }),
  ).toBe("conflict");
});
it("rechecks return and day after fetching overdue work", async () => {
  const { t, read } = await setup();
  const loanId = (await read())!.loanId;
  await t.run((ctx) => ctx.db.patch(loanId, { status: "approved" }));
  const work = async () =>
    (await t.query(internal.receipts.page, { cursor: null })).items[0];
  const item = await work();
  expect(
    await t.mutation(internal.receipts.accept, { ...item, requestId: "one" }),
  ).toBe("created");
  vi.advanceTimersByTime(86400000);
  const next = await work();
  expect(next.eventKey).not.toBe(item.eventKey);
  expect(
    await t.mutation(internal.receipts.accept, { ...next, requestId: "one" }),
  ).toBe("conflict");
  vi.advanceTimersByTime(86400000);
  expect(
    await t.mutation(internal.receipts.accept, { ...next, requestId: "two" }),
  ).toBe("skipped");
  const third = await work();
  await t.run((ctx) =>
    ctx.db.patch(loanId, { status: "returned", returnedAt: Date.now() }),
  );
  expect(
    await t.mutation(internal.receipts.accept, {
      ...third,
      requestId: "three",
    }),
  ).toBe("skipped");
  expect(await work()).toBeUndefined();
});
