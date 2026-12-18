# LendLoop implementation plan

Baseline inspection found an empty directory without Git, AGENTS.md, dependencies or a lockfile. Initialize main locally. Use npm 11.20.0 and Node 26.13.1. Record resolved versions in package-lock.json.

Each numbered section is a review gate. Record command outcomes and blocked checks separately. Stop for review after each gate and resolve failures before advancing.

## 1. Foundation

- [x] Bootstrap strict Next App Router and typed Convex schema. Check npm ci, dependency tree, codegen, formatting, lint, typecheck and production build.
- [x] Document indexes, trust boundaries and lifecycle. Use Vitest for UTC, inclusive conflicts, possession and listing validators. Exercise invalid writes with convex-test. Inspect ignored files and public fields.

### Compatibility and verification notes

See [architecture](ARCHITECTURE.md). Check [Next installation](https://nextjs.org/docs/app/getting-started/installation), [Clerk App Router](https://clerk.com/docs/nextjs/getting-started/quickstart), [Convex authentication](https://docs.convex.dev/auth/clerk), [backend tests](https://docs.convex.dev/testing/convex-test), [Vitest](https://vitest.dev/guide/), [Playwright](https://playwright.dev/docs/intro) and [n8n Docker](https://docs.n8n.io/hosting/installation/docker/) when updating pins. Select and test the n8n image at gate 4.

- Next 16.5.3, React 19.3.1, Clerk 7.15.3 and Convex 1.52.0. ESLint 10 strict peer installation failed because eslint-plugin-import 2.32.0 supports through ESLint 9. Keep deprecated 9.39.5 for now and revisit before release.
- npm run codegen stopped without CONVEX_DEPLOYMENT. The pinned CLI generated local schema-based files via its undocumented convex codegen --system-udfs --typecheck disable option. This provisional output was replaced in Phase 2.
- git check-ignore matched local environment files, browser auth and n8n storage. Phase 1 had no public functions. The public validator check does not verify a serialized API response.

## 2. Identity and transactions

- [ ] Connect Clerk and Convex using a development issuer. Test missing/expired sessions, concurrent provisioning, default privileges and internal admin bootstrap.
- [ ] Test every direct API as anonymous, lender, borrower, outsider and admin. Check exact public JSON, bounded reads, forged IDs/roles, archive rules, history, trust changes and audit.
- [ ] Exercise every transition, duplicate command, stale approval and atomic outbox insertion. Race competing approvals on a real isolated backend and assert one winner. Verify disjoint approvals both succeed.

## 3. Product experience

- [ ] Build accessible workshop-themed public and member views. Inspect network and HTML for leaks, session isolation and guarded navigation.
- [ ] Playwright with separate development sessions covers sign-in, category filtering, listing CRUD via archive, requests, decisions, cancellation, return, persisted activity and admin permissions.
- [ ] Check 375px, tablet, desktop, keyboard focus, contrast, reduced motion, loading, empty, errors, conflicts and repeated submission.

## 4. Automation

- [ ] Pin n8n, validate Compose, persistence and loopback editor. Verify local Convex connectivity both ways before importing and activating notification, overdue and error workflows. No public tunnel without approval.
- [ ] Test directional HMAC over raw bytes including Unicode, path/header changes, stale timestamps, replay, size, invalid recipients and conflicting keys on both receivers.
- [ ] Verify actual mock receipts for each transition, concurrent duplicates, UTC daily pagination, empty pages and return races. Inject timeouts, permanent errors and ambiguous responses. Check leases, bounded retries, reconciliation and triggered error workflow evidence.

## 5. Release evidence

- [ ] Reproduce clean setup, CI, audit, secret scan, production headers and full automated suite. Separate live evidence from fixtures.
- [ ] Complete README, environment matrix, architecture, security, contracts, production gaps and five-minute walkthrough. Review Git status and map each gate to evidence.

## Operator dependencies

Use local secret configuration only. Live verification needs Clerk development accounts, isolated Convex configuration, Docker access, n8n encryption and separate signing keys. No external deployment, publishing or real messaging. Docker Compose reported 5.7.1 with a config access warning. Engine access remains unchecked.

### Phase 1 results

- npm ci --prefer-offline installed 403 packages. npm reported zero vulnerabilities and an esbuild postinstall policy warning. npm ls --depth=0 listed the pinned tree.
- npm test passed 23 tests across two files. npm run lint, npm run typecheck, npm run format:check and npm run build passed. The webpack build prerendered the static shell and default missing page.
- Standard code generation was subsequently verified locally in Phase 2.

## Phase 2 local evidence

Phase 1 code generation blocker resolved. Standard npm run codegen and local Convex dev generated current bindings, replacing the provisional output. The backend is isolated on loopback. The reserved test issuer https://clerk.invalid cannot authenticate real sessions.

- npm run lint, npm run typecheck and npm run build passed after correcting React session initialization. Production smoke test without Clerk keys returned 200 for / and 503 for all five protected paths. This verifies fail-closed behavior only.
- npm test passed 29 tests in three files. tests/convex/access.test.ts covers all anonymous privileged calls, cross-account checks, defaults, admin bootstrap and restrictions, exact public rows, history, UTC possession, duplicate transitions and scheduled recovery.
- npm run test:race passed against a running local Convex backend on port 3210. Two independent HTTP clients using the local operator identity simulation competed over the same day. One approved, one returned CONFLICT and one approval event appeared. The script leaves fictitious history and archived tools locally. Never use it with real data.
- Git ignores .convex and .env.local. Only local development credentials were generated. No external deployment.
- Still open: real Clerk sign-in, expired and refreshed tokens, account switching, rendered private routes, browser caching and production client inspection with configured credentials. Phase 3 supplies the views. Phase 4 supplies dispatch. No notification has been delivered.

### Local operator setup

1. Use npm ci and npx convex dev on the isolated local project. Keep generated .env.local and .convex private. With the backend running, use npm run test:race for the simulation.
2. Enable the Convex integration in a Clerk development application. Put its publishable and secret keys in .env.local as named in ../.env.example. Replace the non-resolving test issuer using npx convex env set CLERK_JWT_ISSUER_DOMAIN with the development issuer URL as the final argument. Check the token audience is convex. Restart Next and let Convex reload the auth config.
3. After sign-in provisions an account, the deployment owner must verify its tokenIdentifier against the intended Clerk account in the private dashboard. Run internal users:bootstrap with that users document ID as userId in the local Convex dashboard. The admin_granted audit row identifies the elevated account. Operator identity must be tracked separately by the deployment owner.
4. Verify two real users, one separate admin, session expiry, refresh, sign-out and account switching. Check private navigation and direct API denial before signing off the live gate.

## Phase 3 review evidence

- Public catalogue and Clerk entry use the App Router. Authenticated navigation, listings, requests, lender decisions, returns, activity and admin use the protected layout. Convex computes whether approval and return are currently eligible. Mutations recheck those rules.
- npm test passed 29 tests. npm run lint and npm run typecheck passed. npm run test:ui passed with Chrome and isolated mocked Convex hooks. It exercises filters, mobile dialogs, focus, Escape, invalid dates, creation, cancellation, approval, activity and role visibility. No credentials or application bypass are involved.
- npm run test:public uses the production build on loopback and local Convex on port 3210 only. Run this only on an isolated development backend. The test creates a labelled fixture with local operator simulation, checks the exact WebSocket row, checks HTML and DOM for private fields, checks widths of 375, 768 and 1440 pixels and follows the keyboard CTA. It archives the listing and retains local test history. Screenshots are ignored by Git.
- Live gate open. Configure the real Clerk development issuer and keys per Phase 2. Verify separate user sessions, session refresh, full lending and admin journeys, role isolation and real sign-out. Verify private layouts on tablet and desktop. The isolated tests do not establish live authentication. Check an overnight UTC rollover separately, since reads based on server time can stay stale until a subscription refreshes. No n8n delivery was tested.

## Phase 4 local verification

See [workflow contracts](WORKFLOW_CONTRACTS.md) and [operations guide](../n8n/README.md). Tests used Docker Desktop, local Convex, the loopback TLS relay and fictitious identities. No cloud endpoint or external delivery.

- docker compose config --quiet passed. The first import collided with SQLite startup migrations. Offline import succeeded for all three workflows. An initial error test found the error handler inactive. After publishing it and restarting, docker compose ps reported healthy on 127.0.0.1:5678. n8n --version returned 3.6.8 and list:workflow --active=true confirmed all three persisted.
- npm run test:automation observed one actual persisted mock receipt for each tested transition. npm run test:race passed again with dispatch enabled.
- npm run test:signatures rejected missing, stale, future, wrong-key and tampered requests with 401 on both receivers. A deliberately signed invalid target produced 500 through the production webhook and the dedicated Error Trigger logged the failed notification execution (23). A subsequent valid workflow run passed.
- Manual n8n daily execution using the documented CLI returned created 1, then duplicates 1, then zero work after return. Six simultaneous fresh signed callbacks converged on one reminder. Repeating six against an existing receipt left one record. A different valid recipient returned 409. The temporary local fixture module was removed.
- npm test passed 38 tests. npm run typecheck and npm run lint passed. Transport failures, 429, 503, permanent rejection, lease expiry, lost acknowledgment, retry limit, stale work and UTC changes were tested in isolation. The scheduled 09:00 trigger was published but no wall-clock occurrence was observed. No third-party provider, production environment or real Clerk login was tested.
- git check-ignore matched both local environment files and the certificate and key. A local comparison found none of the three generated signing/encryption values in the 76 Git-visible files checked.
