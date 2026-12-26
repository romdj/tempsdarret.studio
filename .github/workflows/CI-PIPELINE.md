# Checks

Checks run when a pull request into `dev` is opened or updated. Pushing to a
branch, merging into `dev` and pushing to `main` start nothing. A pull request
that only changes documentation starts nothing either.

To check any other branch, for example `main` before a deployment, open
**Actions → Checks → Run workflow** and pick the branch.

| Job | What it does | Blocks on |
| --- | --- | --- |
| Lint, build and audit | Lints, type checks and builds every package, service and the website, then audits dependencies | Any error, or a high or critical vulnerability that has a fix |
| Tests | Every test of every service with coverage, then the full journeys across services, against real MongoDB and Kafka | Any failing test |
| Security analysis (CodeQL) | Looks for unsafe code. Findings appear in the Security tab | The analysis itself failing |
| Code quality (SonarQube Cloud) | Quality gate, with the coverage of the Tests job. Needs the `SONAR_TOKEN` secret | The quality gate |
| Website scan (ZAP) | Scans the built website. Only when `frontend/` or `.zap/` changes | Any alert not listed in `.zap/rules.tsv` |

## Good to know

- A new push to a pull request cancels the checks of the previous push.
- The Tests job runs `test:coverage`, which includes the unit, contract,
  component and integration tests. The separate `test:*` scripts are for local use.
- Unit tests and lint also run before each commit and push on your machine.
- A pull request that builds on another one is checked once its base is `dev`
  and something is pushed to it. Otherwise, run the checks by hand.
- `deploy-frontend.yml` only runs by hand until the infrastructure is ready.
