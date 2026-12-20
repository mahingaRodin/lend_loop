import { convexTest } from "convex-test";
import { expect, it, vi } from "vitest";
import { api, internal } from "../../convex/_generated/api";
import schema from "../../convex/schema";

it("maintains one UTC day marker and refreshes a future booking at midnight", async () => {
  vi.useFakeTimers();
  try {
    vi.setSystemTime(Date.UTC(2030, 1, 28, 23, 59, 59));
    const t = convexTest(schema, import.meta.glob("../../convex/**/*.ts"));
    const owner = t.withIdentity({ tokenIdentifier: "calendar-owner" });
    const borrower = t.withIdentity({ tokenIdentifier: "calendar-borrower" });
    await owner.mutation(api.users.provision, {});
    await borrower.mutation(api.users.provision, {});
    const toolId = await owner.mutation(api.tools.create, {
      name: "Calendar fixture",
      condition: "good",
      shortDescription: "Fixture",
      category: "other",
    });
    const loanId = await borrower.mutation(api.loans.request, {
      toolId,
      startDate: "2030-03-01",
      endDate: "2030-03-01",
    });
    await owner.mutation(api.loans.approve, { loanId });
    const tick = () => t.mutation(internal.calendar.refresh, {});
    await tick();
    await tick();
    expect(await t.query(api.tools.listPublicAvailable)).toHaveLength(1);
    const before = await t.run((ctx) => ctx.db.query("calendar").unique());
    vi.setSystemTime(Date.UTC(2030, 2, 1));
    await tick();
    const after = await t.run((ctx) => ctx.db.query("calendar").unique());
    expect(after?._id).toBe(before?._id);
    expect(after?.utcDay).toBe(before!.utcDay + 1);
    expect(await t.query(api.tools.listPublicAvailable)).toEqual([]);
    expect((await owner.query(api.loans.incomingRequests))[0].canReturn).toBe(
      true,
    );
  } finally {
    vi.useRealTimers();
  }
});
