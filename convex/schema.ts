import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";
import { categories, conditions } from "./lib/domain";
const times = { createdAt: v.number(), updatedAt: v.number() };
export const category = v.union(...categories.map((x) => v.literal(x)));
export const condition = v.union(...conditions.map((x) => v.literal(x)));
export const status = v.union(
  v.literal("pending"),
  v.literal("approved"),
  v.literal("declined"),
  v.literal("cancelled"),
  v.literal("returned"),
);
const event = {
  loanId: v.id("loans"),
  eventKey: v.string(),
  recipientId: v.id("users"),
  correlationId: v.string(),
};
export const publicTool = v.object({ name: v.string(), category });
export default defineSchema({
  calendar: defineTable({ utcDay: v.number() }),
  users: defineTable({
    tokenIdentifier: v.string(),
    role: v.union(v.literal("user"), v.literal("admin")),
    trustedLender: v.boolean(),
    ...times,
  }).index("by_identity", ["tokenIdentifier"]),
  tools: defineTable({
    ownerId: v.id("users"),
    name: v.string(),
    category,
    condition,
    shortDescription: v.string(),
    archivedAt: v.optional(v.number()),
    ...times,
  })
    .index("by_owner", ["ownerId"])
    .index("by_archive_category", ["archivedAt", "category"]),
  loans: defineTable({
    toolId: v.id("tools"),
    borrowerId: v.id("users"),
    lenderId: v.id("users"),
    startDate: v.string(),
    endDate: v.string(),
    deadline: v.number(),
    status,
    returnedAt: v.optional(v.number()),
    ...times,
  })
    .index("by_tool_status", ["toolId", "status", "startDate"])
    .index("by_borrower_status", [
      "borrowerId",
      "status",
      "toolId",
      "startDate",
      "endDate",
    ])
    .index("by_lender_status", ["lenderId", "status"])
    .index("by_status_deadline", ["status", "deadline"]),
  automationEvents: defineTable({
    ...event,
    eventType: status,
    toolLabel: v.string(),
    startDate: v.string(),
    endDate: v.string(),
    state: v.union(
      v.literal("queued"),
      v.literal("dispatching"),
      v.literal("accepted"),
      v.literal("recorded"),
      v.literal("retryable"),
      v.literal("terminal"),
    ),
    attempts: v.number(),
    nextAttemptAt: v.number(),
    leaseUntil: v.optional(v.number()),
    errorCode: v.optional(v.string()),
    ...times,
  })
    .index("by_key", ["eventKey"])
    .index("by_due", ["state", "nextAttemptAt"])
    .index("by_loan", ["loanId", "createdAt"]),
  notificationReceipts: defineTable({
    ...event,
    eventType: v.union(status, v.literal("overdue")),
    outcome: v.literal("mock_recorded"),
    recordedAt: v.number(),
    fingerprint: v.string(),
    reminderDate: v.optional(v.string()),
  })
    .index("by_key", ["eventKey"])
    .index("by_loan", ["loanId", "recordedAt"]),
  auditEvents: defineTable({
    actorId: v.id("users"),
    target: v.union(v.id("users"), v.id("tools"), v.id("loans")),
    eventType: v.union(
      status,
      v.literal("archived"),
      v.literal("trust_granted"),
      v.literal("trust_revoked"),
      v.literal("admin_granted"),
    ),
    timestamp: v.number(),
    outcome: v.literal("applied"),
  }).index("by_target", ["target", "timestamp"]),
  replayKeys: defineTable({ requestId: v.string(), expiresAt: v.number() })
    .index("by_request", ["requestId"])
    .index("by_expiry", ["expiresAt"]),
});
