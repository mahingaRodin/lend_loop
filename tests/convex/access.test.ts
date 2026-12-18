import { convexTest } from "convex-test";
import { expect, it, vi, afterEach } from "vitest";
import schema from "../../convex/schema";
import { api, internal } from "../../convex/_generated/api";
const tool = {
  name: "Drill",
  category: "power_tools",
  condition: "good",
  shortDescription: "For fixtures",
} as const;
const page = { paginationOpts: { numItems: 20, cursor: null } };
const day = (n = 0) =>
  new Date(Date.now() + 86400000 * n).toISOString().slice(0, 10);
const range = (n = 0, m = n) => ({ startDate: day(n), endDate: day(m) });
afterEach(() => vi.useRealTimers());
async function fixture() {
  const t = convexTest(schema, import.meta.glob("../../convex/**/*.ts"));
  const [a, b, c, d] = ["a", "b", "c", "d"].map((tokenIdentifier) =>
    t.withIdentity({ tokenIdentifier }),
  );
  await Promise.all(
    [a, b, c, d, a].map((x) => x.mutation(api.users.provision, {})),
  );
  const users = await t.run((ctx) => ctx.db.query("users").take(10));
  expect(users).toHaveLength(4);
  expect(users.every((u) => u.role === "user" && !u.trustedLender)).toBe(true);
  const owner = users.find((u) => u.tokenIdentifier === "a")!._id;
  await t.mutation(internal.users.bootstrap, {
    userId: users.find((u) => u.tokenIdentifier === "d")!._id,
  });
  const toolId = await a.mutation(api.tools.create, tool);
  const request = { toolId, ...range() };
  const loanId = await b.mutation(api.loans.request, request);
  return { t, a, b, c, d, toolId, loanId, request, owner };
}
it("denies every privileged query and command without identity", async () => {
  const { t, loanId, toolId, request, owner } = await fixture();
  for (const call of [
    () => t.query(api.users.me),
    () => t.mutation(api.users.provision),
    () => t.query(api.tools.listAvailableForMembers, {}),
    () => t.query(api.tools.myListings),
    () => t.mutation(api.tools.create, tool),
    () => t.mutation(api.tools.update, { toolId, ...tool }),
    () => t.mutation(api.tools.archive, { toolId }),
    () => t.mutation(api.loans.request, request),
    () => t.query(api.loans.myRequests),
    () => t.query(api.loans.incomingRequests),
    () => t.query(api.loans.activity, { loanId }),
    ...[
      api.loans.approve,
      api.loans.decline,
      api.loans.cancel,
      api.loans.markReturned,
    ].map((fn) => () => t.mutation(fn, { loanId })),
    () => t.query(api.admin.lenders),
    () => t.query(api.admin.listLoans, page),
    () => t.mutation(api.admin.archiveListing, { toolId }),
    () =>
      t.mutation(api.admin.setTrustedLender, { userId: owner, trusted: true }),
  ])
    await expect(call()).rejects.toThrow("UNAUTHENTICATED");
});
it("rejects spoofing and horizontal access, including unrelated admins", async () => {
  const { a, b, c, d, toolId, loanId, request, owner } = await fixture();
  await expect(a.mutation(api.loans.request, request)).rejects.toThrow(
    "FORBIDDEN",
  );
  await expect(b.mutation(api.loans.request, request)).rejects.toThrow(
    "CONFLICT",
  );
  await expect(
    b.mutation(api.users.provision, { role: "admin" } as never),
  ).rejects.toThrow();
  await expect(
    b.mutation(api.tools.create, { ...tool, ownerId: owner } as never),
  ).rejects.toThrow();
  await expect(
    b.mutation(api.tools.archive, { toolId: "invalid" as never }),
  ).rejects.toThrow();
  await expect(
    b.mutation(api.tools.create, { ...tool, name: " " }),
  ).rejects.toThrow("INVALID_INPUT");
  await expect(
    b.mutation(api.loans.request, { toolId, ...range(-1) }),
  ).rejects.toThrow("INVALID_INPUT");
  for (const x of [b, c, d]) {
    await expect(
      x.mutation(api.tools.update, { toolId, ...tool }),
    ).rejects.toThrow("FORBIDDEN");
    await expect(x.mutation(api.tools.archive, { toolId })).rejects.toThrow(
      "FORBIDDEN",
    );
    for (const command of [
      api.loans.approve,
      api.loans.decline,
      api.loans.markReturned,
    ])
      await expect(x.mutation(command, { loanId })).rejects.toThrow(
        "FORBIDDEN",
      );
  }
  await expect(c.query(api.loans.activity, { loanId })).rejects.toThrow(
    "FORBIDDEN",
  );
  await expect(c.mutation(api.loans.cancel, { loanId })).rejects.toThrow(
    "FORBIDDEN",
  );
  expect(await c.query(api.loans.myRequests)).toEqual([]);
  await expect(c.query(api.admin.listLoans, page)).rejects.toThrow("FORBIDDEN");
  await expect(c.query(api.admin.lenders)).rejects.toThrow("FORBIDDEN");
  await expect(
    c.mutation(api.admin.setTrustedLender, { userId: owner, trusted: true }),
  ).rejects.toThrow("FORBIDDEN");
  await expect(
    c.mutation(api.admin.archiveListing, { toolId }),
  ).rejects.toThrow("FORBIDDEN");
});
it("projects exact public JSON, releases on return, and preserves history", async () => {
  const { t, a, b, toolId, loanId } = await fixture();
  const catalogue = async () =>
    JSON.parse(JSON.stringify(await t.query(api.tools.listPublicAvailable)));
  expect(await catalogue()).toStrictEqual([
    { name: "Drill", category: "power_tools" },
  ]);
  await a.mutation(api.loans.approve, { loanId });
  expect(await catalogue()).toEqual([]);
  await expect(a.mutation(api.tools.archive, { toolId })).rejects.toThrow(
    "CONFLICT",
  );
  await a.mutation(api.loans.markReturned, { loanId });
  await expect(a.mutation(api.loans.markReturned, { loanId })).rejects.toThrow(
    "INVALID_TRANSITION",
  );
  expect(await catalogue()).toHaveLength(1);
  await a.mutation(api.tools.archive, { toolId });
  expect(await catalogue()).toEqual([]);
  expect(await b.query(api.loans.myRequests)).toMatchObject([
    { status: "returned", toolName: "Drill" },
  ]);
  expect(await b.query(api.loans.activity, { loanId })).toHaveLength(3);
});
it("supports admin oversight, trust revocation, archive and resolution", async () => {
  const { a, b, c, d, t, loanId, owner, toolId, request } = await fixture();
  expect((await d.query(api.admin.listLoans, page)).page).toHaveLength(1);
  expect(await d.query(api.admin.lenders)).toMatchObject([{ userId: owner }]);
  for (const trusted of [true, false]) {
    await d.mutation(api.admin.setTrustedLender, { userId: owner, trusted });
    expect(await b.query(api.tools.listAvailableForMembers, {})).toMatchObject([
      { trustedLender: trusted },
    ]);
  }
  const pending = await c.mutation(api.loans.request, request);
  const later = await c.mutation(api.loans.request, { toolId, ...range(2) });
  await a.mutation(api.loans.approve, { loanId });
  await d.mutation(api.admin.archiveListing, { toolId });
  await expect(
    a.mutation(api.loans.approve, { loanId: later }),
  ).rejects.toThrow("CONFLICT");
  await expect(b.mutation(api.loans.request, request)).rejects.toThrow(
    "FORBIDDEN",
  );
  await c.mutation(api.loans.cancel, { loanId: pending });
  await a.mutation(api.loans.decline, { loanId: later });
  await a.mutation(api.loans.markReturned, { loanId });
  const audits = await t.run((ctx) => ctx.db.query("auditEvents").take(20));
  expect(audits.map((x) => x.eventType)).toEqual(
    expect.arrayContaining([
      "archived",
      "trust_granted",
      "trust_revoked",
      "cancelled",
      "declined",
      "returned",
    ]),
  );
});
it("enforces inclusive overlap, overdue possession and stale start dates", async () => {
  vi.useFakeTimers();
  vi.setSystemTime(Date.UTC(2031, 0, 1));
  const { a, b, c, loanId, toolId } = await fixture();
  const second = await c.mutation(api.loans.request, {
    toolId,
    ...range(1, 3),
  });
  const crossing = await b.mutation(api.loans.request, {
    toolId,
    ...range(3, 5),
  });
  const stale = await c.mutation(api.loans.request, { toolId, ...range() });
  await a.mutation(api.loans.approve, { loanId });
  await a.mutation(api.loans.approve, { loanId: second });
  await expect(
    a.mutation(api.loans.markReturned, { loanId: second }),
  ).rejects.toThrow("INVALID_TRANSITION");
  await expect(
    a.mutation(api.loans.approve, { loanId: crossing }),
  ).rejects.toThrow("CONFLICT");
  vi.setSystemTime(Date.UTC(2031, 0, 2));
  const future = await c.mutation(api.loans.request, { toolId, ...range(6) });
  await expect(
    a.mutation(api.loans.approve, { loanId: future }),
  ).rejects.toThrow("CONFLICT");
  await a.mutation(api.loans.markReturned, { loanId });
  await expect(
    a.mutation(api.loans.approve, { loanId: stale }),
  ).rejects.toThrow("CONFLICT");
  await a.mutation(api.loans.approve, { loanId: future });
});
it("reports missing dispatch configuration without claiming delivery", async () => {
  vi.useFakeTimers();
  const { t, b, loanId } = await fixture();
  await t.finishAllScheduledFunctions(vi.runAllTimers);
  expect(await b.query(api.loans.activity, { loanId })).toMatchObject([
    { state: "terminal", type: "pending" },
  ]);
  expect(
    await t.run((ctx) => ctx.db.query("notificationReceipts").take(1)),
  ).toEqual([]);
});
