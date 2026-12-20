# LendLoop architecture

The implementation is a single Next.js application with a Convex backend and a local n8n integration.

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

Daily UTC n8n schedule → signed overdue page → signed receipts → atomic eligibility check and one mock reminder per loan/day → participant subscription. Verify raw body and route using separate directional keys. Isolate editor and restrict diagnostics. See [workflow contracts](WORKFLOW_CONTRACTS.md) for retry and delivery semantics.

## Query budgets and consistency

Public discovery checks at most 200 active candidates and returns at most 40 available rows. Member catalogue, personal lists and lender selector cap at 100 records per query. Admin loan history uses cursor pagination capped at 100. Activity merges recent receipts and outstanding events into at most 20 rows. Larger catalogues need continued pagination. An internal UTC midnight cron updates one calendar document. Catalogue and loan reads subscribe to that document to re-evaluate time-dependent availability. Mutations always use the server clock. A delayed cron can delay display updates.

Each transition inserts a stable loan ID plus status event once, protected by the atomic source-state check. The mutation schedules dispatch immediately. The recovery cron finds expired leases and due retries every minute. Only a verified write-back creates a mock receipt.

## Trust boundaries

```mermaid
flowchart LR
  Visitor -->|tools:listPublicAvailable| Convex
  Browser --> Next[Next.js App Router]
  Next --> Clerk
  Browser -->|Clerk token| Convex
  Convex -->|indexed transaction| DB[(Convex data)]
  DB -->|outbox| Dispatch[Internal action]
  Dispatch -->|signed POST| N[n8n]
  N -->|signed HTTPS| Relay[Local TLS relay]
  Relay -->|two loopback paths| Convex
  Convex -->|authorized subscriptions| Browser
```

## Loan lifecycle

```mermaid
stateDiagram-v2
  [*] --> pending
  pending --> approved: lender checks availability
  pending --> declined: lender
  pending --> cancelled: borrower
  approved --> returned: lender on or after start
  note right of approved
    Overdue is derived from the deadline.
  end note
```

## Approval and notification

```mermaid
sequenceDiagram
  participant L as Lender
  participant C as Convex
  participant A as Dispatch
  participant N as n8n
  L->>C: loans:approve
  C->>C: Verify actor, status, tool and approved index range
  alt Overlap or unresolved possession
    C-->>L: CONFLICT
  else Available
    C->>C: Commit loan, audit, event and schedule
    C-->>L: Approved
    C->>A: automation:dispatch
    A->>C: Claim lease
    A->>N: POST /webhook/lendloop-events
    N->>C: POST /automation/receipts
    C-->>N: created or duplicate
    N-->>A: Acknowledge
    C-->>L: loans:activity
  end
```

Two simultaneous approvals read overlapping indexed ranges. Convex optimistic concurrency control retries an invalidated transaction. On retry the committed reservation is visible, so the conflicting mutation aborts before writing its event. Pending requests remain independent. A client-side availability check alone could race, and synchronous external delivery could repeat on transaction retry. These risks motivated the indexed transaction and durable outbox.

## Daily reminders

```mermaid
sequenceDiagram
  participant N as n8n daily or manual
  participant C as Convex
  loop Bounded pages
    N->>C: POST /automation/overdue
    C-->>N: Eligible reminders and cursor
    loop Each item
      N->>C: POST /automation/receipts
      C->>C: Check borrower, current day, deadline, status and key
      C-->>N: created, duplicate or skipped
    end
  end
```

A return between the read and write suppresses the reminder. A failed batch can run again without repeating already-recorded mock effects. Keeping receipts in Convex avoids reconciling a separate business database with n8n execution history.
