# 013: CI on GitHub Actions

**Status:** In progress

## Goal

On every push and pull request, GitHub checks the whole project: lint, types, unit tests, tests against a real Postgres, and the build of the API and the web app. A broken change shows up red before anyone deploys it.

## Scope

- `.github/workflows/ci.yml` with two jobs, `api` and `web`, running in parallel.
- **`api` job:**
  - Postgres 17 as a job **service**, with a database named `billing_test`.
  - A **test certificate generated on the fly** with `openssl`. The `.pfx` never goes in the repository.
  - Steps: `npm ci`, `prisma generate`, `prisma migrate deploy`, lint, typecheck, unit tests, e2e tests, build.
- **`web` job:** `npm ci`, lint, build.
- New API script: `"typecheck": "tsc --noEmit"`. `test:e2e` already exists.
- The e2e database URL can come from the environment (`DATABASE_URL_TEST`), so the same config works locally (`localhost:55101`) and in CI (`localhost:5432`).
- A CI status badge in the README.

## Engineering rules

- **Same commands as local:** CI runs exactly the scripts we run on our machines. No CI-only commands for the checks themselves.
- **Same versions as local:**
  - Node comes from `.nvmrc` (22).
  - npm is upgraded to 11, so `npm ci` honors the `allowScripts` approvals in `package.json` (Prisma's install scripts).
  - Dependencies come from the committed `package-lock.json` (`npm ci`).
- **No secrets:** CI needs no real key. The certificate is self-signed and generated per run, the password is a test value, and the LLM is never called. The e2e tests use a fake model, and the eval is not part of CI.
- **Generated code is generated:** `src/generated` is git-ignored, so `prisma generate` runs before lint, types and tests.
- **The e2e safety net stays:** the tests refuse any database not named `billing_test`, in CI too.

## Non-goals

- Running the AI eval in CI. It calls a paid model and needs an API key. The CI gate on eval accuracy is its own deliverable.
- Deploying (Railway, Neon, Vercel). That comes later.
- Branch protection rules on GitHub.

## Contract

**Workflow:** `.github/workflows/ci.yml`, triggered `on: [push, pull_request]`.

**`api` job environment**

| Variable | Value |
|---|---|
| `DATABASE_URL` | `postgresql://revenueai:revenueai@localhost:5432/billing_test`, used by `migrate deploy` |
| `DATABASE_URL_TEST` | same URL, used by the e2e config |
| `CERT_PFX_PATH` | `certs/test.pfx` |
| `CERT_PASSWORD` | `teste123` |

**Code changes**

- `apps/api/package.json`: add the `typecheck` script.
- `apps/api/vitest.config.e2e.ts`: `DATABASE_URL: process.env.DATABASE_URL_TEST ?? 'postgresql://revenueai:revenueai@localhost:55101/billing_test'`.
- `README.md`: the CI badge (`https://github.com/<owner>/RevenueAI/actions/workflows/ci.yml/badge.svg`).

## Acceptance criteria

- [ ] Locally, the full sequence passes in order:
  - in `apps/api`: `npm ci`, `prisma generate`, `migrate deploy`, lint, typecheck, test, test:e2e, build;
  - in `apps/web`: `npm ci`, lint, build.
- [ ] After pushing, the **Actions** tab shows the `api` and `web` jobs **green**.
- [ ] Breaking a test on purpose turns the `api` job **red**, and fixing it turns it green again. Do this on a throwaway branch, so `main` never gets a broken commit.
- [ ] The README shows the CI badge.

## Notes

- `npm ci` deletes `node_modules` and installs exactly what the lockfile says. That's why the lockfiles must be committed, and they are.
- "Cannot find module ../generated/prisma/client.js" in CI means `prisma generate` didn't run first.
- An e2e timeout in CI usually means the certificate or its password is missing. There is no `.env` in CI: everything comes from the job's `env` and the certificate step.
- `setup-node` with `cache: npm` caches the npm download cache by lockfile, which makes reruns faster.
