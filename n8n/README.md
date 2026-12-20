# Local LendLoop workflows

Use only a dedicated local development project. The editor binds to 127.0.0.1:5678. Docker Desktop must support host.docker.internal reaching the Windows loopback interface. Do not publish the editor. Use localhost in your browser, finish local owner setup yourself and retain the encryption key with the volume. No editor account is included.

## Initial setup

1. Start local Convex with npx convex dev. Verify the client port is 3210 and the HTTP actions port is 3211. Never target production with the fixtures.
2. Copy n8n/.env.example to n8n/.env. Set CONVEX_HTTP_URL to https://host.docker.internal:3443. Supply independent high-entropy values for N8N_ENCRYPTION_KEY, CONVEX_TO_N8N_HMAC_SECRET and N8N_TO_CONVEX_HMAC_SECRET. Use at least 32 random bytes each encoded as hex. Keep these private. In root .env.convex.local put just the two matching directional variables and N8N_WEBHOOK_URL=http://127.0.0.1:5678/webhook/lendloop-events. Run npx convex env set --from-file .env.convex.local against the isolated local project. Never print resolved Compose configuration.
3. Generate a dedicated self-signed certificate locally. The node pins this certificate for the callback origin. Renew before 90 days and recreate the container and relay after rotation. From the project root with OpenSSL configured run

```sh
openssl req -x509 -newkey rsa:2048 -nodes -keyout n8n/local.key -out n8n/local.pem -days 90 -subj /CN=host.docker.internal -addext subjectAltName=DNS:host.docker.internal
npm run relay
```

4. Leave that relay running. In a separate terminal run the following for a fresh installation. The offline import avoids racing SQLite startup migrations. Do not reimport over edited workflows. The named volume holds the database. The custom node loads from a read-only bind mount. It uses Node crypto, fs for the trust certificate and HTTPS with fixed destinations. No Code node access to secrets or extra sandbox permissions is required.

```sh
docker compose config --quiet
docker compose run --rm --no-deps n8n import:workflow --separate --input=/imports
docker compose run --rm --no-deps n8n publish:workflow --id=LendLoopErrors01
docker compose run --rm --no-deps n8n publish:workflow --id=LendLoopNotify01
docker compose run --rm --no-deps n8n publish:workflow --id=LendLoopDaily001
docker compose up -d --wait
docker compose ps
```

5. Verify all three workflow IDs in the editor. When importing through the UI, reselect the error workflow in both primary workflow settings if IDs changed and publish all three, including the error handler. Only production webhook POST /webhook/lendloop-events is signed. The schedule is 09:00 UTC. Run the daily workflow using Manual in the editor or the PowerShell command below. Filter CLI output because unfiltered execution metadata can contain sensitive values.

```powershell
docker compose exec -T -e N8N_RUNNERS_BROKER_PORT=5681 n8n n8n execute --id=LendLoopDaily001 | Select-String '"(created|duplicates|skipped|status)":'
```

## Local verification

### Automatic schedule smoke test

With local Convex and the TLS relay running, execute this PowerShell command from the repository root. Use an isolated development backend. Any overdue fixture can receive a real simulated receipt.

```powershell
docker compose run --rm --no-deps -T -e N8N_USER_FOLDER=/tmp/lendloop-schedule -v "${PWD}/tests/integration/schedule.mjs:/tmp/check.mjs:ro" --entrypoint node n8n /tmp/check.mjs
```

The test checks the exported daily UTC rule, then imports a copy into a temporary n8n database with a ten-second interval. It waits for a trigger-mode execution to complete the signed callback path. It publishes no editor ports and leaves the regular workflow schedule unchanged. Success with zero work verifies the empty page. To test delivery, use the overdue fixture below before the test. For evidence of an actual 09:00 run, keep the regular service, Convex and relay running across 09:00 UTC and filter timestamped container logs for `LendLoop reminder summary`. Restart the regular service after updating the mounted node.

### Other local tests

- npm run test:automation uses local operator impersonation and fictitious accounts. It expects a running local stack, creates a tool and verifies five transition types via persisted activity. The listing is archived after the test.
- npm run test:signatures sends invalid requests to both receivers and deliberately sends a signed nonexistent target to the production webhook. Expect HTTP 500 for that deliberate failure and a redacted entry from the Error Trigger. Inspect with docker compose logs n8n filtered for "LendLoop failure". Re-run test:automation to show recovery.
- For overdue testing only, copy tests/integration/overdue.fixture.txt to convex/localFixture.ts in the isolated local deployment. Wait for dev sync, then run npx convex run localFixture:seed. Run the daily command twice. Expect one created and one duplicate for this fixture. Run node tests/integration/return-fixture.mjs to test six parallel callbacks and a contradictory recipient, return and archive. Run the daily command again. For a fresh callback race, seed a second fixture and run the return script immediately. Remove only that temporary localFixture.ts after testing and wait for codegen. Never include it in a release.
- On failure, check the healthy container, relay certificate dates, system clocks, directional key pairing, production URL and execution association. Do not log request bodies. Inspect automationEvents in the local Convex dashboard. After correcting the cause run internal automation:retry with the terminal event ID. Retry preserves the logical key. Daily work can be run again safely. Stop with docker compose stop and end the relay process. Do not discard the volume.

The local setup disables successful and failed execution payload retention. Use redacted container logs and Convex records for evidence. n8n warns about its default internal task runner. These workflows use no Code nodes. Use isolated runners and controlled editor access before production.
