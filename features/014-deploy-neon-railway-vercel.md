# 014: Deploy (Neon, Railway, Vercel)

**Status:** Done

## Goal

A public link where anyone can see the system working end to end: the web screen on **Vercel**, the API as a Docker image on **Railway**, and the database on **Neon**. From that link, an order becomes an approved invoice stored in the production database, with its DANFE.

## Scope

- `apps/api/Dockerfile`: a two-stage build.
  1. Install dependencies, `prisma generate` and build.
  2. Runtime image with **`openssl`**, because the NF-e library calls the binary to read the `.pfx`.
- `apps/api/.dockerignore`: `node_modules`, `dist`, `.env`, `certs` and `src/generated`.
- Root `.gitignore` as a safety net for secrets in any folder: `.env`, `.env.*`, `*.pfx`, `*.key` and `certs/`.
- **Local rehearsal:** build the image, run the migrations with it, and run the API container against the local Postgres. Then do the full flow (draft → approve → DANFE) against that container **before** deploying.
- **Neon:** a project in São Paulo (`sa-east-1`) or the closest region. It gives two URLs: **pooled** (`-pooler` in the host) for the app and **direct** for migrations.
- **Railway:** a service from the GitHub repo.
  - Root Directory `apps/api`. Railway finds the Dockerfile on its own.
  - Pre-deploy command: `npx prisma migrate deploy`.
  - A public domain.
- **Vercel:** the same repo, Root Directory `apps/web`, with `NEXT_PUBLIC_API_URL` set to the Railway URL.
- **Seed once** against Neon, using the direct URL.
- **README:** the live links and the Neon cold-start note.

## Engineering rules

- **Secrets only in platform variables.** Nothing secret in the repo or in the image: no `.env` and no `.pfx`. The test certificate goes to Railway as base64 text (`CERT_PFX_BASE64`), which `sign.ts` already supports.
- **Migrations use the direct URL.** `prisma.config.ts` already prefers `DIRECT_URL`. The app uses the pooled `DATABASE_URL`.
- **Ship what was tested.** The image is built and run locally, with the full flow, before going to Railway.
- **Production LLM key with a spending limit.** The public API has no login, so anyone with the link can create drafts and spend LLM credit. Use a separate OpenRouter key for production, with a low credit limit.
- **Still test-only fiscal setup:** homologation, a fictitious emitter, and the simulated issuer (BR-21, BR-23). The public link never produces a real NF-e.

## Non-goals

- Login, users and rate limiting.
- Custom domains.
- Continuous deployment gated on CI. Railway and Vercel deploy on push by default, and gating them on green CI comes later.
- Running the AI eval in production.

## Contract

**Railway variables** (`PORT` is set by Railway; don't define it):

| Variable | Value |
|---|---|
| `DATABASE_URL` | Neon **pooled** URL (`…-pooler…`) |
| `DIRECT_URL` | Neon **direct** URL |
| `CERT_PFX_BASE64` | `base64 -w0 certs/test.pfx` |
| `CERT_PASSWORD` | `teste123` |
| `OPENROUTER_API_KEY` | the production key, with a spending limit |
| `LLM_MODEL` | `openai/gpt-4.1-mini` |
| `WEB_ORIGIN` | the Vercel URL, without a trailing slash |

**Vercel variable:** `NEXT_PUBLIC_API_URL` = the Railway URL. It is baked in at build time, so changing it requires a redeploy.

**Local rehearsal on Linux:**

- Reach the host's Postgres from a container with `--add-host=host.docker.internal:host-gateway`.
- Map port `55102:3000` with `PORT=3000`. Stop `npm run start:dev` first, because it uses the same port.

## Acceptance criteria

**Local (Docker image):**

- [x] `docker build` of `apps/api` succeeds.
- [x] `npx prisma migrate deploy` runs inside the image against the local Postgres.
- [x] The API container answers `GET /health` with `{"ok":true}`.
- [x] With the local web screen pointing at the container, a draft is approved and its DANFE opens. This proves `openssl` and `CERT_PFX_BASE64` work inside the image.

**Production:**

- [x] `https://<app>.up.railway.app/health` returns `{"ok":true}`, and `/docs` opens Swagger.
- [x] The Vercel URL opens the screen and lists the drafts, with no CORS error.
- [x] From the Vercel URL, an order is approved, its DANFE opens, and the invoice is in the Neon database.
- [x] `git ls-files` lists no `.env`, `.pfx` or `.key`.
- [x] The README has the live links and the cold-start note.

## Notes

- **Neon Free sleeps after ~5 minutes idle**, so the first request after that takes a few seconds. This is not a bug: say so in the README.
- `migrate deploy` with the pooled URL can hang or fail. That is why migrations use `DIRECT_URL`.
- **The seed truncates every table.** Run it **once**, on the empty Neon database, never after real use.
- An OpenSSL error on approval inside the container means the image is missing the `openssl` package.
- If a `.pfx` or `.env` is ever committed, rotate it: generate a new certificate or key. Even test secrets get rotated, to build the habit.
- Railway has no South America region. Pick the closest one (US East).
- **Railway built with Railpack instead of the Dockerfile** ("No start command detected"): the Root Directory was not set, so Railway looked at the repo root. Set it to `apps/api`.
- **`NEXT_PUBLIC_API_URL` without `https://`** makes the browser treat it as a path on the Vercel site (404 on `vercel.app/<railway-host>/orders`).
- **Vercel won't save a `NEXT_PUBLIC_` variable marked Sensitive.** The API URL is public anyway, so store it as a plain (Config) variable.
- **`WEB_ORIGIN` with a trailing slash breaks CORS:** the browser compares origins character by character.
- **Seeding from a network that blocks port 5432:** seed a temporary local database, export its data with `pg_dump --data-only --inserts`, and run it in Neon's SQL Editor (it works over HTTPS). Insert in foreign-key order: Customer, Product, Lot.
