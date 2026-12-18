import { expect, it } from "vitest";
import {
  booking,
  listing,
  blocks,
  overdue,
  overlaps,
} from "../../convex/lib/domain";
const now = Date.parse("2028-02-01T23:59:59.999Z");
const start = "2028-02-01";
const end = "2028-02-29";
const range = booking(start, end, now);
it("includes today, leap day and the full last day", () => {
  expect(range.deadline).toBe(Date.parse("2028-03-01T00:00Z"));
  expect(booking(end, end, now).deadline).toBe(range.deadline);
  expect(booking(start, "2028-03-01", now)).toBeDefined();
  expect(booking("2028-07-30", "2028-07-30", now)).toBeDefined();
});
it.each([
  ["2028-01-31", start],
  [end, start],
  [start, "2028-03-02"],
  [start, "2028-02-30"],
  [start, "2028-2-02"],
  [start, "2028-02-02Z"],
  [start, "garbage"],
  ["2028-07-30", "2028-07-31"],
])("rejects %s to %s", (a, b) =>
  expect(() => booking(a, b, now)).toThrow("INVALID_INPUT"),
);
it("rejects a non-leap February 29", () =>
  expect(() =>
    booking("2027-02-29", "2027-02-29", Date.UTC(2027, 1, 1)),
  ).toThrow());
const future = booking("2028-03-01", "2028-03-01", now);
it("handles exact, nested, touching and adjacent ranges symmetrically", () => {
  for (const r of [
    range,
    booking("2028-02-03", "2028-02-04", now),
    booking(end, "2028-03-01", now),
    future,
  ]) {
    expect(overlaps(range, r)).toBe(r !== future);
    expect(overlaps(r, range)).toBe(r !== future);
  }
});
it("blocks future possession at midnight until return", () => {
  const loan = { ...range, status: "approved" };
  expect(overdue(loan, range.deadline - 1)).toBe(false);
  expect(blocks(loan, future, range.deadline - 1)).toBe(false);
  expect(blocks(loan, future, range.deadline)).toBe(true);
  expect(blocks(loan, range, now)).toBe(true);
  for (const status of ["pending", "returned", "declined", "cancelled"])
    expect(blocks({ ...loan, status }, range, range.deadline)).toBe(false);
});
const tool = {
  name: " Saw ",
  category: "hand_tools",
  condition: "good",
  shortDescription: "Sharp",
};
it("trims and allowlists", () =>
  expect(listing({ ...tool, ...{ role: "admin" } })).toEqual({
    ...tool,
    name: "Saw",
  }));
it.each([
  { name: " " },
  { shortDescription: "\t" },
  { condition: "bad" },
  { category: "unknown" },
  { name: "a".repeat(81) },
  { shortDescription: "a".repeat(281) },
  { name: 42 },
])("rejects invalid listing %#", (patch) =>
  expect(() => listing({ ...tool, ...patch })).toThrow("INVALID_INPUT"),
);
