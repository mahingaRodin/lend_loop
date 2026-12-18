import { ConvexError } from "convex/values";
export const categories = [
  "power_tools",
  "hand_tools",
  "garden",
  "kitchen",
  "camping",
  "other",
] as const;
export const conditions = ["like_new", "good", "fair", "needs_care"] as const;
const DAY = 86400000;
function invalid(): never {
  throw new ConvexError("INVALID_INPUT");
}

function text(value: unknown, max: number) {
  if (typeof value !== "string") invalid();
  const clean = value.trim();
  if (!clean || clean.length > max) invalid();
  return clean;
}
function choice<T extends string>(value: unknown, allowed: readonly T[]): T {
  return allowed.find((item) => item === value) ?? invalid();
}
export function listing(input: {
  name: unknown;
  shortDescription: unknown;
  category: unknown;
  condition: unknown;
}) {
  return {
    name: text(input.name, 80),
    shortDescription: text(input.shortDescription, 280),
    category: choice(input.category, categories),
    condition: choice(input.condition, conditions),
  };
}
function day(value: unknown) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value))
    invalid();
  const ms = Date.parse(value + "T00:00:00Z");
  if (!Number.isFinite(ms) || new Date(ms).toISOString().slice(0, 10) !== value)
    invalid();
  return ms;
}
export function booking(startDate: string, endDate: string, now: number) {
  const start = day(startDate),
    end = day(endDate),
    today = Math.floor(now / DAY) * DAY;
  if (
    !Number.isFinite(now) ||
    start < today ||
    end < start ||
    end - start >= 30 * DAY ||
    end > today + 180 * DAY
  )
    invalid();
  return { startDate, endDate, deadline: end + DAY };
}
type Range = { startDate: string; endDate: string };
export function overlaps(a: Range, b: Range) {
  return a.startDate <= b.endDate && b.startDate <= a.endDate;
}
type Reservation = Range & { status: string; deadline: number };
export function overdue(loan: Reservation, now: number) {
  return loan.status === "approved" && now >= loan.deadline;
}
export function blocks(loan: Reservation, range: Range, now: number) {
  return (
    overdue(loan, now) || (loan.status === "approved" && overlaps(loan, range))
  );
}
