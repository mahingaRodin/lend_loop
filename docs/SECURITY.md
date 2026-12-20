# Security review

## Threat model

Assume a visitor can inspect HTML and network traffic, a member can call Convex directly with arbitrary arguments, and a webhook caller can replay or alter requests. A trusted deployment operator can run internal functions. The local Docker host and its administrators can access development secrets. Keep the stack on a trusted workstation.

| Risk                           | Control and evidence                                                                                                                                                                                                                                                                                                 |
| ------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Identity forgery               | Clerk signs the Convex token. convex/auth.config.ts binds issuer and application ID. convex/lib/auth.ts derives the actor from verified identity. tests/convex/access.test.ts exercises missing identities and role injection. Live development issuer, token expiry and refresh passed. See the verification guide. |
| Cross-account access           | Tools check ownership, loan commands check the actual participant, and admin operations call the admin helper. Internal bootstrap and dispatch are unavailable as user commands. The same tests exercise outsider and admin denials.                                                                                 |
| Discovery leaks                | tools:listPublicAvailable explicitly builds name/category pairs. No private query preload. tests/e2e/public.mjs checks a real socket payload and the page against the fixture ID and description. Account-specific clients are keyed by session and user. Private pages are dynamic and marked no-store.             |
| Bad input and script injection | Convex validators, strict dates, trimmed lengths, enums and bounded reads. React renders text without dangerous HTML. tests/unit/domain.test.ts and tests/convex/schema.test.ts cover malformed data. Titles are public free text. Owners must omit personal details. There is no automated content moderation.      |
| Concurrent reservations        | Approval reads the approved interval index inside the mutation. tests/integration/local-race.mjs uses competing local clients. Duplicate status changes cannot emit another outbox row.                                                                                                                              |
| Forged or repeated callbacks   | Separate HMAC keys, raw bytes, bounded body, fixed path, timestamp window, request IDs, semantic fingerprints and transactional receipt check. See signing, outbox and live signature tests. Only a recorded receipt counts.                                                                                         |
| SSRF and CSRF                  | Fixed service destinations, no payload-selected URL and no redirect following in dispatch. Backend commands use Convex identity. Integration routes use signatures and ignore browser cookies. No custom cookie-authenticated mutation route. Reassess origin and CSRF checks before adding one.                     |
| Sensitive logging              | No contact fields or raw payloads in audit or activity. n8n execution payload retention disabled. Logs use opaque references. Restrict Docker and Convex access. Treat references as sensitive operational metadata.                                                                                                 |

## Access matrix

| Operation                                     | Allowed actor                                                |
| --------------------------------------------- | ------------------------------------------------------------ |
| Current public availability                   | Anyone, name and category only                               |
| Member catalogue and listing creation         | Provisioned member                                           |
| Edit or ordinary archive                      | Owner, with archive restrictions                             |
| Request or cancel                             | Non-owner borrower acting as self, pending cancellation only |
| Approve, decline, return                      | Actual lender only                                           |
| Personal history and activity                 | Corresponding participant, with separate admin oversight     |
| All loans, forced archive, lender endorsement | Verified admin                                               |
| Change roles or replay terminal event         | Deployment operator through internal functions               |
| Receipt writes and overdue pages              | Authenticated service only                                   |

## Browser policy

The proxy generates a per-request nonce for dynamically rendered scripts, forbids framing and objects, restricts sources and includes nosniff, referrer and permissions policies. Convex HTTP and socket origins come from the configured client origin. Clerk needs its issuer and challenge resources. Inline styles are allowed for Clerk styling or development, and eval is development-only. HSTS is conditional on actual production HTTPS. Validate HTTPS forwarding, Clerk resources and authentication flows in staging. See [Clerk CSP guidance](https://clerk.com/docs/guides/secure/best-practices/csp-headers).

## Residual risk

Keep .env files, local database state, keys, certificates and browser sessions outside Git. The CI checker detects common patterns, not every possible credential. Rotate compromised values and restrict editor ownership. Replay keys expire after the signature window, but audit and receipt history persist with the assessment database. A production retention and deletion policy is required. Query caps and duplicate suppression limit some abuse. Robust rate limiting, bot defenses, external log retention controls and independent security testing remain open. See [production readiness](PRODUCTION_READINESS.md).
