# Demo and verification

## What was actually verified

Checks ran locally on Windows with Node 26.13.1, npm 11.20.0, Chrome, local Convex, Docker Desktop and n8n 3.6.8. Standalone automation scripts use local identity simulation. The separate member test uses real Clerk development sessions. All notifications are simulated.

| Gate                      | Command                                                      | Observed outcome                                                                                                                                                                                                                                                                             |
| ------------------------- | ------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Install                   | npm ci --prefer-offline                                      | Separate temporary directory, 403 packages installed. npm warned about deprecated ESLint 9 and esbuild install policy.                                                                                                                                                                       |
| Dependency check          | npm audit --audit-level=high                                 | Zero known vulnerabilities reported at the time of the run                                                                                                                                                                                                                                   |
| Code quality              | npm run format:check, npm run lint, npm run typecheck        | Passed locally                                                                                                                                                                                                                                                                               |
| Unit and backend          | npm test                                                     | 39 tests across six files passed, including the simulated UTC midnight tick, authorization, scheduling, invalid signatures and retry cases                                                                                                                                                   |
| Clean build               | npm run build                                                | Passed with local configuration and separately from a fresh dependency installation using Git-visible files without environment files                                                                                                                                                        |
| Isolated UI               | npm run test:ui                                              | Chrome passed with mocked hooks. Filters, date validation, keyboard dialogs, actions and role visibility                                                                                                                                                                                     |
| Public production browser | npm run test:public                                          | Passed against local Convex. Exact WebSocket row, HTML and DOM privacy, real-time archive removal, 375/768/1440 widths, keyboard CTA, unique nonces, no-store, anti-framing, permissions, referrer and nosniff. Anonymous requests to five protected routes denied without configured Clerk. |
| Approval concurrency      | npm run test:race                                            | Two clients contested dates, one approval, one conflict and one approval event                                                                                                                                                                                                               |
| Automation                | npm run test:automation                                      | Pending, approved, returned, declined and cancelled each produced one persisted mock receipt for the checked transition                                                                                                                                                                      |
| Rejection and recovery    | npm run test:signatures                                      | Five invalid requests rejected on each receiver. A signed nonexistent target deliberately induced HTTP 500. The error workflow logged the failure. A subsequent valid test passed.                                                                                                           |
| Daily reminders           | Manual n8n CLI and node tests/integration/return-fixture.mjs | Phase 4 observed one creation, one duplicate, then no work after return. Six parallel writes converged on one receipt. See [commands](../n8n/README.md).                                                                                                                                     |
| Configuration             | docker compose config --quiet, docker compose ps             | Configuration valid, service healthy on loopback. Three workflows persisted after restart.                                                                                                                                                                                                   |
| Secret hygiene            | npm run check:secrets, git check-ignore                      | Git-visible pattern check passed. Local session, key, environment and database paths are ignored.                                                                                                                                                                                            |
| Live accounts             | npm run test:members                                         | Passed with three separate Clerk development sessions on the local production build. See below.                                                                                                                                                                                              |
| Hosted CI                 | .github/workflows/ci.yml                                     | [GitHub run 50620172926](https://github.com/mahingaRodin/lend_loop/actions/runs/50620172926) passed for cda12ed. Live account checks are separate.                                                                                                                                           |

## Clerk development verification

Chrome reached the real Clerk sign-in form from a protected route. Three disposable accounts signed in through short-lived Clerk sign-in tickets. This verified real sessions and the Convex issuer, but did not exercise a human password, email code or Google login. The Playwright suite created and edited a tool, filtered the catalogue, requested, approved and returned a loan, inspected mock activity, cancelled and declined additional requests, checked borrower denial, granted and revoked trust and archived the listing. The final pages fit 375, 768 and 1440 pixel viewports.

A separate local browser check waited past the original token lifetime. Convex accepted the refreshed token and rejected the expired one. Signing out redirected a protected request to sign-in. Switching to a borrower in that same browser denied admin access and hid the admin link. The temporary local identities were retired, the admin role revoked and all three disposable Clerk users and saved sessions removed. Archived fixture records remain for referential integrity.

## Follow-up verification

The [previous hosted run](https://github.com/mahingaRodin/lend_loop/actions/runs/50399013457) for 30bc3fc failed in the secret check because a whitespace expression crossed newlines after empty example assignments. Local commit be39094 restricts those matches to horizontal whitespace. The updated checker passes locally. The corrected scanner also passed on GitHub.

The [automatic trigger smoke test](../n8n/README.md#automatic-schedule-smoke-test) ran in a disposable database with a ten-second interval. The empty run completed in trigger mode with all counters zero. A second trigger created one mock reminder for an isolated overdue fixture. Six parallel callbacks left exactly one receipt, a conflicting recipient was rejected, and the fixture was returned and archived. The original 09:00 UTC rule was verified in the export but its wall-clock firing has not been observed. After restart the regular service was healthy and all five notification transition checks passed again.

## Reproduce the local checks

Follow the [setup guide](../README.md) first. Use Windows Chrome for Playwright or set BROWSER_CHANNEL to a supported installed channel. The local test scripts expect a dedicated Convex backend on port 3210 and the generated local operator configuration. Run the public test after the production build. It starts its own server on 4353. Use separate terminals for Convex, the callback relay and Next.js. Tests leave fictitious loan history and archived listings. Use an isolated disposable project.

```sh
npm ci
npm run format:check
npm run lint
npm run typecheck
npm test
npm run test:ui
npm run build
npm run test:public
npm run test:race
npm run test:signatures
npm run test:automation
npm run check:secrets
npm audit --audit-level=high
```

After configuring a real development issuer and matching Clerk keys, rebuild and run `npm run start -- -H 127.0.0.1 -p 4351`. Use three separate development sessions. Sign in interactively in each Playwright window and close it after reaching the workspace. Create the ignored .auth directory first. The saved files contain credentials. Never share them or include them in CI.

```sh
npx playwright open --channel=chrome --save-storage=.auth/owner.json http://127.0.0.1:4351/sign-in
npx playwright open --channel=chrome --save-storage=.auth/borrower.json http://127.0.0.1:4351/sign-in
npx playwright open --channel=chrome --save-storage=.auth/admin.json http://127.0.0.1:4351/sign-in
npm run test:members
```

Bootstrap the admin through the private dashboard before running the suite. Use fresh sessions and the functioning local notification stack. Delete the temporary session files after testing. The test changes trust for the fixture lender, so use an initially untrusted disposable account. Production TLS and a real-time 09:00 UTC firing remain unobserved.

## Five-minute walkthrough

Prepare three signed-in profiles, the local stack, a disposable overdue fixture and the redacted error log. This is a reviewer script, not a claim of a completed Clerk demo.

1. **0:00–0:40** Open the public page. Inspect a Convex WebSocket result. The tool object contains only name and category. Explain why a current result does not promise future dates.
2. **0:40–1:40** The lender lists a tool. The borrower selects its category and requests inclusive UTC dates. Submit a second overlapping range before approval.
3. **1:40–2:40** Approve the first request. The competing request can no longer be approved. Show the race test for direct concurrent calls. Expand notification activity and distinguish queued, accepted and mock recorded.
4. **2:40–3:40** Run the manual overdue workflow twice using the [fixture instructions](../n8n/README.md). Inspect one receipt, return the tool, then verify the next run has no eligible item for that loan.
5. **3:40–4:30** Show the admin all-loan view. Toggle lender trust, archive a listing and verify its history remains. Try the admin route as a normal member.
6. **4:30–5:00** Show the error workflow log and a successful retry or subsequent run. Explain why the transaction and notification delivery are separate. Close with the [production gaps](PRODUCTION_READINESS.md).
