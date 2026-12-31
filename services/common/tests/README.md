# End-to-end tests

They start all six services, each with its own `npm start` and database, on a real
Kafka and MongoDB, and use only their HTTP API. Emails are not sent: links are read
from the events behind them. No gateway or website is involved.

| File | What it covers |
|---|---|
| `e2e-inprocess/01-main-path` | a shoot from its creation to its deletion: client, guest, visitor and photographer |
| `e2e-inprocess/02-when-things-go-wrong` | power cuts, a long stop, a double click, a mistyped address |

`support/stack.ts` starts, stops and restarts the services.

## Running them

```bash
# From the project root. The two values only have to be set.
JWT_SECRET=x STUDIO_EMAILS=studio@example.com docker compose up -d --wait mongodb kafka
pnpm --filter @tempsdarret/shared build
cd services/common/tests && pnpm test
```

It takes about four minutes: Kafka waits 30 seconds before it replaces a service
that was cut off. Stop any other running copy of the services first, since they
would take part of the events. Set `E2E_MONGO_URI` and `E2E_KAFKA_BROKERS` to use
other servers.
