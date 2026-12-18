# LendLoop architecture

Phase 1 defines schema and validation only. The following access and transaction rules are implementation requirements for subsequent phases.

## Data boundaries

The browser renders Next.js and Clerk. Convex verifies the token and derives the actor. Client navigation has no authority. Use direct typed queries and mutations to avoid duplicating permissions in Next.js.

| Table                | Indexed access and disclosure                                                                                                                                                                                                                                                                                      |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| users                | Atomically find or insert by verified tokenIdentifier. Default user, untrusted. No contact fields. Only internal bootstrap changes role.                                                                                                                                                                           |
| tools                | Owner index for management, archive prefix with optional category for discovery. Public rows allow exactly name and category via publicTool. Check current availability before visible limit. No private preload or identifiers. Member cards add ID, condition, description, availability, isMine and trust only. |
| loans                | Tool/status/start for reservations, borrower/status/tool/dates for duplicate pending requests, lender/status for incoming, status/deadline for overdue. Participant views and minimal admin review only. Retain referenced listings.                                                                               |
| automationEvents     | Atomic event key lookup, state and due time for bounded dispatch and expired lease recovery, loan history for safe timeline.                                                                                                                                                                                       |
| notificationReceipts | Immutable mock successes by logical key and loan history. Compare validated fingerprints on retries.                                                                                                                                                                                                               |
| replayKeys           | Internal request ID lookup and expiry batches after freshness window.                                                                                                                                                                                                                                              |
| auditEvents          | Restricted target history for applied transitions and admin operations. Retain through demo, purge with isolated test data.                                                                                                                                                                                        |

Paginate private lists. For public discovery scan indexed batches within a documented work budget, returning fewer rows on exhaustion. Use the earliest approved start for each tool to check current possession. For future ranges also check the last approved start through the requested end against the requested start. This relies on non-overlapping approved intervals. Never truncate a conflict check to a display page. Convex indexes do not enforce uniqueness. Read and insert in one mutation and test real contention.

## Lifecycle

Use server UTC calendar days inclusive, today through day 180, maximum 30 days. Midnight following the last day starts overdue possession. A current reservation blocks today and an overdue approval blocks every new approval until returned. Future disjoint bookings remain possible before that deadline. Recompute time-sensitive views at UTC rollover.

- Non-owner requests active tool → pending. Equivalent pending duplicates fail. Pending does not reserve.
- Pending → approved by lender after transactional ownership, archive, start date, possession and inclusive overlap checks. Pending → declined by lender or cancelled by borrower even after archive.
- Approved → returned once by lender from start day onward. Release immediately. Repeated transitions return conflict without effects.
- Owner alone edits and can archive without outstanding approvals. Admin can archive regardless. Preserve history and returns. Admin may manage trust and inspect loans without acting for participants.

## Automation boundary

Commit transition, audit, stable outbox event and internal scheduling together. Creation and cancellation target lender, other transitions target borrower. Dispatch separately to a fixed n8n webhook. Acknowledgment means accepted. Only a verified receipt records mock delivery. Use finite backoff, leases and recovery for missing receipts.

Daily UTC n8n schedule → signed overdue page → signed receipts → atomic eligibility check and one mock reminder per loan/day → participant subscription. Verify raw body and route using separate directional keys. Isolate editor and restrict diagnostics. No live workflow exists in Phase 1.

## Phase 2 implementation limits

Public discovery checks at most 200 active candidates and returns at most 40 available rows. Member catalogue, personal lists and lender selector cap at 100 records per query. Admin loan history uses cursor pagination capped at 100. Activity merges recent receipts and outstanding events into at most 20 rows. Larger catalogues need continued pagination. Clients must refresh time-dependent subscriptions at UTC rollover.

Each transition inserts a stable loan ID plus status event once, protected by the atomic source-state check. A scheduled internal check marks still-unclaimed work retryable after five minutes. Delivery, retry dispatch and reconciliation are deferred to Phase 4. The mock receipt table remains empty until a verified write-back.
