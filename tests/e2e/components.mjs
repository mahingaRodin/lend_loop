// In-memory component harness only. No Next routes, credentials or network.
import { chromium, expect } from "@playwright/test";
import { build } from "esbuild";
const result = await build({
  stdin: {
    resolveDir: process.cwd(),
    loader: "tsx",
    contents: `
 import {createRoot} from "react-dom/client"
 import {Catalogue,Listings} from "./components/Tools"
 import {Requests,Incoming,Admin} from "./components/Loans"
 const root=createRoot(document.getElementById("root"))
 window.show=(name)=>{const View={Catalogue,Listings,Requests,Incoming,Admin}[name]; root.render(<View key={name}/>)}
 `,
  },
  plugins: [
    {
      name: "fixture",
      setup(b) {
        b.onResolve({ filter: /^convex\/react$/ }, () => ({
          path: "mock",
          namespace: "fixture",
        }));
        b.onLoad({ filter: /.*/, namespace: "fixture" }, () => ({
          resolveDir: process.cwd(),
          contents: `
 import {getFunctionName} from "convex/server"
 const tool={toolId:"fixture",name:"Fixture saw",category:"hand_tools",condition:"good",available:true,shortDescription:"Example"}
 const loan={loanId:"fixture",toolName:tool.name,status:"pending",canApprove:true,startDate:"2030-01-01",endDate:"2030-01-01"}
 export function useQuery(fn,args){
 switch(getFunctionName(fn)){
 case "users:me":return {isAdmin:!!window.admin}
 case "loans:activity":return [{type:"pending",state:"queued",timestamp:0}]
 case "loans:incomingRequests":case "loans:myRequests":return [loan]
 default:return args?.category==="garden"?[]:[tool]
 }}
 export function useMutation(fn){return async data=>{window.lastCall=getFunctionName(fn);await new Promise(r=>setTimeout(r,250))}}
 export function usePaginatedQuery(){return {results:[loan],status:"Exhausted"}}
 `,
        }));
      },
    },
  ],
  jsx: "automatic",
  bundle: true,
  write: false,
  define: { "process.env.NODE_ENV": '"production"' },
});
const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || "chrome",
});
try {
  const page = await browser.newPage({ viewport: { width: 375, height: 812 } });
  await page.setContent('<main id="root"></main>');
  await page.addStyleTag({ path: "app/globals.css" });
  await page.addScriptTag({ content: result.outputFiles[0].text });
  const show = (name) => page.evaluate((n) => window.show(n), name);
  const button = (name) => page.getByRole("button", { name, exact: true });
  await show("Catalogue");
  await page.getByLabel("Category").selectOption("garden");
  await expect(page.getByText("No matching tools yet.")).toBeVisible();
  await page.getByLabel("Category").selectOption("hand_tools");
  await button("Request dates").click();
  await expect(page.getByLabel("Start date")).toBeFocused();
  await page.getByLabel("Start date").fill("2000-01-01");
  await page.getByLabel("End date").fill("2000-01-01");
  await button("Send request").click();
  await expect(page.getByRole("alert")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(button("Request dates")).toBeFocused();
  for (const [view, action, confirm, fn] of [
    ["Listings", "List a tool", "Save listing", "tools:create"],
    ["Requests", "Cancel request", "Confirm cancellation", "loans:cancel"],
    ["Incoming", "Approve", "Confirm approval", "loans:approve"],
  ]) {
    await show(view);
    await button(action).click();
    if (view === "Listings") {
      await page
        .getByRole("dialog")
        .getByLabel("Name", { exact: true })
        .fill("Saw");
      await page
        .getByRole("dialog")
        .getByLabel("Short description")
        .fill("Test");
    }
    await button(confirm).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    expect(await page.evaluate(() => window.lastCall)).toBe(fn);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(375);
  }
  await page.getByText("Notification activity").click();
  await expect(page.getByText(/Request · Queued/)).toBeVisible();
  await show("Admin");
  await expect(page.getByRole("alert")).toContainText(
    "Administrator access required",
  );
  await page.evaluate(() => (window.admin = true));
  await show("Requests");
  await button("Cancel request").waitFor();
  await show("Admin");
  await button("Mark Trusted Lender").waitFor();
  console.log("Isolated component checks passed with mocked hooks");
} finally {
  await browser.close();
}
