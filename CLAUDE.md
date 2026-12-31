# CLAUDE.md

The rules for every agent in this repository. It wins over other documents,
except `GOVERNANCE.md` on who owns what. Keep communication short, clear and
easy to follow.

## What this is

A photographer's website and client portal: public pages, private galleries
opened by an emailed link, photo downloads. One photographer, one studio.

| Folder | Holds |
| --- | --- |
| `frontend/` | The website, in SvelteKit |
| `services/*-service/` | Six Fastify services: user, invitation, shoot, file, portfolio, notification |
| `packages/shared/` | Code the services share: sign-in, events, settings, schemas |
| `packages/models/`, `packages/events/` | The API (TypeSpec) and event (AsyncAPI) contracts |
| `infrastructure/kong/` | The gateway in front of the services. `api-gateway/` holds no code |
| `docs/adr/` | Why things are the way they are |

## Rules that must hold

- Services talk through Kafka events, never by direct HTTP.
- Untyped input (HTTP, Kafka) is parsed with zod at the boundary.
- A visitor sees only published photos; a client or guest only their own gallery.
- French comes first: follow `docs/style/french-style-guide.md`.
- Pages and their addresses follow `sitemap.md`.

## How we work

- Node 24, pnpm (npm is refused), Vitest. After `pnpm install` and
  `pnpm run build`, check with `pnpm run lint`, `pnpm run check` and
  `pnpm run test:unit`.
- Component and integration tests need MongoDB and Kafka:
  `docker compose up -d mongodb zookeeper kafka`, with a filled-in `.env`.
- Conventional Commits, with the scopes in `commitlint.config.js`.
- Never use `--no-verify`. Never commit secrets, client names or client photos:
  the repository is public.
- "Tested" means: the command and its real output are in the pull request.
- Say "I assume" for what you didn't check.

## Decisions

Write each one with who and when. An agent's own idea is "Proposed" until Romain
says yes, so that it doesn't become a rule by being repeated.

- **Decided:** `dev` is the trunk. `main` is for deployment, and only Romain moves
  it (Romain, 2026-12-26).
- **Decided:** a pull request has 30 files at most, or a 5 minute read (Romain,
  2026-12-26).
- **Decided:** a gallery link waits 7 days for its first click, then the device
  stays signed in (Romain, 2026-12-26). Replaces the 15 minutes of ADR-003.
- **Decided:** the address carries the language, `/fr` or `/en` (Romain,
  2026-12-26).
- **Decided:** Labo stays an internal engine for one studio. No accounts for other
  photographers in v1 (Romain, 2026-12-26).
