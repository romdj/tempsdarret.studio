# End-to-end tests

They start all six services, each with its own `npm start` and database, on a real
Kafka and MongoDB. No email leaves the machine: links are read from
the events behind them, and `03-emails` sends to a stand-in for Resend, the provider.
The `e2e-inprocess` files use only the services' HTTP API. `e2e-browser` adds the
built website, the real gateway settings and a Chromium browser.

| File | What it covers |
|---|---|
| `e2e-inprocess/01-main-path` | a shoot from its creation to its deletion: client, guest, visitor and photographer |
| `e2e-inprocess/02-when-things-go-wrong` | power cuts, a long stop, a double click, a mistyped address |
| `e2e-inprocess/03-emails` | the emails as the provider receives them, an outage, a refusal and a second try |
| `e2e-browser/journeys` | what the photographer, a client on a phone, a guest and a visitor do on the website |

`support/stack.ts` starts, stops and restarts the services; `support/website.ts` does
the same for the gateway, the website and the browser.

## Running them

```bash
# From the project root. The two values only have to be set.
JWT_SECRET=x STUDIO_EMAILS=studio@example.com docker compose up -d --wait mongodb kafka
pnpm --filter @tempsdarret/shared build
cd services/common/tests && pnpm test
```

It takes about five minutes: Kafka waits 30 seconds before it replaces a service
that was cut off. Stop any other running copy of the services first, since they
would take part of the events. Set `E2E_MONGO_URI` and `E2E_KAFKA_BROKERS` to use
other servers.

The browser journeys take one more minute and are run by hand. They need Docker on
Linux, for the gateway, and Chromium (`npx playwright install chromium` once):

```bash
pnpm run test:browser
```
