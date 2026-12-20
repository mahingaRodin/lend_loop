// Opt-in integration test using separate, disposable Clerk development sessions.
import { chromium, expect } from "@playwright/test";
import { existsSync } from "node:fs";
import { randomUUID } from "node:crypto";
const roles = ["owner", "borrower", "admin"];
const origin = "http://127.0.0.1:4351";
if (!roles.every((role) => existsSync(".auth/" + role + ".json"))) {
  console.error(
    "Blocked: missing local Clerk session files. See docs/DEMO_AND_VERIFICATION.md.",
  );
  process.exit(2);
}
const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || "chrome",
});
const name = "Review tool " + randomUUID().slice(0, 8);
const button = (view, name) => view.getByRole("button", { name, exact: true });
const card = (page) => page.getByRole("article").filter({ hasText: name });
const dialog = (page) => page.getByRole("dialog");
const go = async (page, path) => {
  await page.goto(origin + path);
  await expect(page.getByRole("navigation")).toBeVisible({ timeout: 20000 });
};
try {
  const [owner, borrower, admin] = await Promise.all(
    roles.map(async (role, i) => {
      const context = await browser.newContext({
        storageState: ".auth/" + role + ".json",
        viewport: { width: [1440, 375, 768][i], height: 900 },
      });
      return context.newPage();
    }),
  );
  await go(owner, "/my-listings");
  await button(owner, "List a tool").click();
  await dialog(owner).getByLabel("Name", { exact: true }).fill(name);
  await dialog(owner)
    .getByLabel("Short description")
    .fill("Isolated browser test");
  await button(dialog(owner), "Save listing").click();
  await expect(card(owner)).toBeVisible();
  await button(card(owner), "Edit").click();
  await dialog(owner).getByLabel("Short description").fill("Updated fixture");
  await button(dialog(owner), "Save listing").click();
  await expect(card(owner)).toContainText("Updated fixture");
  await go(borrower, "/tools");
  await borrower
    .getByRole("combobox", { name: "Category" })
    .selectOption("power_tools");
  await button(card(borrower), "Request dates").click();
  const today = new Date().toISOString().slice(0, 10);
  for (const field of ["Start date", "End date"])
    await dialog(borrower).getByLabel(field).fill(today);
  await button(dialog(borrower), "Send request").click();
  await expect(card(borrower)).toContainText("Request sent");
  await go(owner, "/incoming-requests");
  for (const [title, submit] of [
    ["Approve", "Confirm approval"],
    ["Mark returned", "Confirm return"],
  ]) {
    await button(card(owner), title).click();
    await button(dialog(owner), submit).click();
  }
  await go(borrower, "/my-requests");
  await expect(card(borrower)).toContainText("Returned");
  await card(borrower).locator("summary").click();
  await expect(card(borrower)).toContainText("Mock recorded", {
    timeout: 30000,
  });
  for (const [actor, action, submit, status] of [
    [borrower, "Cancel request", "Confirm cancellation", "Cancelled"],
    [owner, "Decline", "Confirm decline", "Declined"],
  ]) {
    await go(borrower, "/tools");
    await button(card(borrower), "Request dates").click();
    for (const field of ["Start date", "End date"])
      await dialog(borrower).getByLabel(field).fill(today);
    await button(dialog(borrower), "Send request").click();
    await expect(card(borrower)).toContainText("Request sent");
    await go(borrower, "/my-requests");
    await button(card(actor), action).click();
    await button(dialog(actor), submit).click();
    await expect(card(borrower).filter({ hasText: status })).toBeVisible();
  }
  await go(borrower, "/admin");
  await expect(
    borrower
      .getByRole("alert")
      .filter({ hasText: "Administrator access required" }),
  ).toBeVisible();
  await go(admin, "/admin");
  const listing = card(admin).filter({ has: button(admin, "Archive") });
  await go(owner, "/tools");
  for (const action of ["Mark Trusted Lender", "Revoke trust"]) {
    await button(listing, action).click();
    await button(dialog(admin), "Confirm change").click();
    await expect(
      card(owner).getByText("Trusted Lender", { exact: true }),
    ).toHaveCount(action === "Revoke trust" ? 0 : 1);
  }
  await button(listing, "Archive").click();
  await button(dialog(admin), "Confirm archive").click();
  await expect(card(admin).filter({ hasText: "Archived" })).toBeVisible();
  for (const page of [owner, borrower, admin])
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
  console.log("Live member lifecycle passed");
} finally {
  await browser.close();
}
