# Automation contracts

## Network and authentication

Convex internal dispatch posts to the loopback n8n production webhook. The mounted private node verifies the raw binary body. Docker callbacks use HTTPS on host.docker.internal:3443 with a dedicated local certificate. A loopback relay forwards only POST /automation/overdue and POST /automation/receipts to 127.0.0.1:3211. Convex verifies the original bytes. The browser has no service access. See [setup](../n8n/README.md).

Use JSON up to 16 KiB and no query parameters. X-LendLoop-Version is v1, X-LendLoop-Timestamp uses Unix seconds within 300 seconds, X-LendLoop-Request-Id is a fresh UUID, X-LendLoop-Event-Key identifies the operation. X-LendLoop-Signature is sha256= followed by 64 lowercase hex characters. Use separate directional HMAC-SHA256 keys. Encode each of the following six fields as UTF-8 followed by LF, then append the original body bytes without reserialization.

```text
v1
POST
/canonical/path
timestamp
requestId
eventKey
```

Convex uses Web Crypto verify and the node uses timingSafeEqual. The cross-runtime fixture in tests/unit/signing.test.ts is non-deployable. The webhook accepts only the registered POST path. Invalid signatures return 401, malformed requests 400 and conflicting valid receipt contents 409. No request can choose a callback destination.

## Payloads and durable effects

- POST /webhook/lendloop-events and POST /automation/receipts use exactly eventKey, loanRef, recipientRef, eventType and correlationId. Example shape below uses placeholders. The correlation ID equals the logical key. No contact details, dates or tool text are needed by this mock provider.
- POST /automation/overdue uses {"eventKey":"overdue-page","cursor":null}. Supply the returned opaque cursor until null. Reads are harmless to repeat. Each item uses the same five fields. Pages contain up to 20 records. A run stops after 50 pages or a stalled cursor. Larger backlogs need a higher-capacity continuation strategy.
- Loan events use loanId:status. The transaction creates one immutable routing snapshot. Pending and cancelled target the lender. All other transitions target the borrower. Receipt creation checks the dispatched event against the snapshot, so delayed historical status events remain identifiable.
- Reminders use overdue:loanId:YYYY-MM-DD. Recheck the current UTC day, approved state, borrower and deadline in the receipt transaction. Returned or stale work is skipped.
- A successful receipt atomically stores a canonical tuple fingerprint and immutable mock record. Repeating the same intent returns duplicate. A contradictory tuple conflicts. Replay IDs for created effects expire after 610 seconds, with bounded cleanup. A repeated valid webhook may reach the receipt endpoint again but cannot repeat the mock effect. Only created produces a new mock log entry.

```json
{
  "eventKey": "<loan>:approved",
  "loanRef": "<loan>",
  "recipientRef": "<borrower>",
  "eventType": "approved",
  "correlationId": "<loan>:approved"
}
```

## Failure handling

A scheduled internal action claims a 60-second lease. Only that attempt may finish. A receipt can win the race with an acknowledgment and remains authoritative. HTTP acceptance alone is not delivery. A one-minute cron takes up to ten due events in each of four recoverable states. Transport errors, 408, 429, 5xx and missing receipts use 30-second exponential backoff with up to 25 percent jitter. Stop after five claims per retry cycle. Other HTTP failures or missing configuration are terminal. Operator retry is internal only.

The node tries a callback at most three times with six-second socket timeouts and bounded backoff. A failed callback fails the execution. The error workflow records a redacted workflow name, execution reference, timestamp and failure class. Successful items already persisted survive a failed batch. Retry by rerunning the workflow. Logged mock delivery is a database record only. External providers would require consent, provider idempotency and reconciliation for ambiguous sends.
