import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";
const crons = cronJobs();
crons.daily(
  "Refresh UTC availability",
  { hourUTC: 0, minuteUTC: 0 },
  internal.calendar.refresh,
  {},
);
crons.interval(
  "Recover due outbox events",
  { minutes: 1 },
  internal.automation.recover,
  {},
);
export default crons;
