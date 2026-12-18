import { convexTest } from "convex-test";
import { expect, it } from "vitest";
import schema, { publicTool } from "../../convex/schema";

it("limits the public validator to name and category", () => {
  expect(Object.keys(publicTool.fields).sort()).toEqual(["category", "name"]);
});

it("accepts a valid user and rejects an invalid tool condition", async () => {
  const t = convexTest(schema, import.meta.glob("../../convex/**/*.ts"));
  const ownerId = await t.run((ctx) =>
    ctx.db.insert("users", {
      tokenIdentifier: "fixture",
      role: "user",
      trustedLender: false,
      createdAt: 0,
      updatedAt: 0,
    }),
  );
  await expect(
    t.run((ctx) =>
      ctx.db.insert("tools", {
        ownerId,
        name: "Saw",
        category: "hand_tools",
        condition: "unknown" as never,
        shortDescription: "Small saw",
        createdAt: 0,
        updatedAt: 0,
      }),
    ),
  ).rejects.toThrow(/condition|union|validator/i);
});
it("rejects unsupported roles at the database boundary", async () => {
  const t = convexTest(schema, import.meta.glob("../../convex/**/*.ts"));
  await expect(
    t.run((ctx) =>
      ctx.db.insert("users", {
        tokenIdentifier: "fixture",
        role: "owner" as never,
        trustedLender: false,
        createdAt: 0,
        updatedAt: 0,
      }),
    ),
  ).rejects.toThrow(/role|union|validator/i);
});
