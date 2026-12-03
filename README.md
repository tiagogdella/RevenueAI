# RevenueAI

[![CI](https://github.com/tiagogdella/RevenueAI/actions/workflows/ci.yml/badge.svg)](https://github.com/tiagogdella/RevenueAI/actions/workflows/ci.yml)

At a rice mill, every customer order turns into an NF-e (Brazilian electronic invoice) typed by hand, at about **15 minutes per invoice**. RevenueAI reads the order with AI and builds the invoice from the customer's history. A person checks and approves it, which takes about **2 minutes**.

**Live demo:** [web app](https://revenue-ai-inky.vercel.app) · [API docs (Swagger)](https://revenueai-production-2019cb77.up.railway.app/docs)

![Demo: an order becomes an approved NF-e with its DANFE](docs/demo.gif)

> The first request can take a few seconds: the database (Neon Free) sleeps after ~5 minutes idle. Everything is test data: fictitious customers, homologation environment, simulated SEFAZ. No real invoice is ever issued.

## The problem

At a mid-sized rice mill, every sale of **rice** or **rice bran** needs an NF-e. Today a billing clerk builds each one by hand.

1. **Read the order.** It arrives by WhatsApp, e-mail or spreadsheet, each customer in their own format.
2. **Fill in the ERP field by field:** customer, product, **lot**, quantity, price, CFOP and **ICMS**.
3. **Check** the lot balance and the current price.
4. **Issue** the invoice.

Most fields are **the same as the last invoice for that customer and product**, yet they are typed again every time.

| | Today |
|---|---|
| Invoices per day | 10–30 (≈ 20 on average) |
| Time per invoice | ≈ 15 min |
| Time per day | ≈ 5 hours of a person's day |
| Time per month (22 working days) | ≈ 110 hours |

**The 3 most common errors**, each one means cancelling or correcting an NF-e:

- **Wrong customer:** a similar name, or another branch.
- **Lot without balance:** the invoice uses a lot that ran out.
- **Outdated price:** an old price is used after the price list changed.

## What it does

1. **The order is pasted or uploaded** as text or a CSV, and the AI reads the customer, the products, the quantities and any price.
2. **The system fills in the rest from rules and history:**
   - the **lot**: the one that expires first with enough balance;
   - the **price**: from the message, else the last approved price for that customer, else the list price plus a question;
   - **CFOP and ICMS**.
3. **A draft appears next to the original message**, with the AI's questions. The clerk can open a **DANFE preview** marked "PRÉVIA — NÃO É NF-e".
4. **On approval, in one database transaction:**
   - the stock is taken;
   - the NF-e XML is **generated, signed and validated against the official XSD**;
   - the authorization is **simulated**;
   - the invoice is saved with its **DANFE** PDF.

![C4 context diagram](docs/c4-context.png)

## Decisions

| Decision | Why |
|---|---|
| **NestJS + Prisma** | Invoicing has many parts: AI, stock, tax rules, XML and an issuer. Nest's modules and dependency injection keep each part swappable: the real SEFAZ issuer or a different LLM is one provider change, and tests swap in fakes the same way. Prisma gives typed queries, versioned migrations and interactive transactions. |
| **Approval is one transaction with `UPDATE … WHERE balance >= quantity`** | Two clerks approving at once must never drive a lot negative. The database checks and takes the stock in a single statement, so there is no gap between reading and writing. If anything fails afterwards (XML, XSD, issuer), the whole approval rolls back. |
| **Simulated issuer** ([ADR 002](docs/adr/002-simulated-issuer.md)) | Transmitting to SEFAZ needs the company's A1 certificate. The issuer sits behind an `Issuer` interface: the simulator builds the same `nfeProc` an authorization returns, and the real one replaces it without touching the approval flow. |
| **xmllint-wasm for XSD validation** | It validates against the **official** NF-e schemas (PL_010h), so a malformed XML fails here, not at SEFAZ. Being WebAssembly, it needs no native libxml2, so it runs the same locally, in CI and in the Docker image. |
| **A person approves every invoice** ([ADR 003](docs/adr/003-human-approval.md)) | A wrong NF-e costs a cancellation and an annoyed customer. The AI prepares the draft, and a person decides. |
| **Ask, don't guess** ([ADR 005](docs/adr/005-ambiguous-customer-ask-dont-guess.md)) | When a message could mean two customers, the AI leaves the customer empty and asks. A question costs seconds; a wrong customer costs an invoice. |
| **Never write to the ERP database** ([ADR 001](docs/adr/001-do-not-write-to-erp.md)) | The ERP integration will be through its import file, so the ERP's own rules stay in charge. |

## Numbers

**Time per invoice**

| | Before | After |
|---|---|---|
| Time per invoice | ≈ 15 min (measured, current process) | ≈ 2 min, from pasting to the DANFE (measured on the live app) |
| At 20 invoices/day | ≈ 5 h/day | ≈ 40 min/day |
| Per month | ≈ 110 h | ≈ 15 h, **≈ 95 hours saved** |

**AI accuracy (eval).**
- 30 hand-written customer messages, each with its expected answer ([apps/api/evals/messages-30.json](apps/api/evals/messages-30.json)).
- Run with `npm run eval` in `apps/api`.
- Model: `openai/gpt-4.1-mini`, temperature 0.

| Metric | Before (2026-11-27) | After ([ADR 005](docs/adr/005-ambiguous-customer-ask-dont-guess.md)) |
|---|---|---|
| Customer · precision | 93.1% (27/29) | 100% (27/27) |
| Customer · recall | 100% (27/27) | 100% (27/27) |
| Customer · ambiguity caught | 33.3% (1/3) | 100% (3/3) |
| Items · precision / recall | 100% (36/36) | 100% (36/36) |
| Quantity right | 100% (36/36) | 100% (36/36) |
| Price right | 100% (36/36) | 100% (36/36) |
| **Whole order right** | **93.3% (28/30)** | **100% (30/30)** |

**Read with care:** 30 messages is a small sample, and each one is worth about 3 points. 100% means no known failure on this set, not that the model never fails.

**Cost:** under **US$ 0.001 per order** in LLM calls (OpenRouter).

**Tests on the stock rule.** They run against a real Postgres on every push (CI):
- Approving takes the stock and creates invoice 1 (BR-11).
- **Two approvals at the same time never make the balance negative.** One gets 201, the other 409, and only one invoice exists (BR-12).
- The same order is never approved twice (BR-13).
- Creating a draft never touches the stock (BR-9).
- The lot is chosen by first-to-expire with enough balance, and an empty lot is skipped (BR-6, BR-7).

## How to run

Requirements: Node 22 (`nvm use`), npm 11, Docker and `openssl`.

```bash
# 1. Database (Postgres 17 on port 55101)
docker compose -p revenueai up -d --wait
docker exec revenueai-db-1 createdb -U revenueai billing_test

# 2. API
cd apps/api
npm install
```

Create `apps/api/.env`:

```env
DATABASE_URL="postgresql://revenueai:revenueai@localhost:55101/billing"
OPENROUTER_API_KEY="<your OpenRouter key>"
LLM_MODEL="openai/gpt-4.1-mini"
CERT_PFX_PATH="certs/test.pfx"
CERT_PASSWORD="teste123"
```

```bash
# Test certificate (self-signed, never committed)
mkdir -p certs
openssl req -x509 -newkey rsa:2048 -sha256 -days 365 -nodes \
  -keyout certs/test.key -out certs/test.crt \
  -subj "/CN=BENEFICIADORA EXEMPLO LTDA:12345678000195/O=CERTIFICADO DE TESTE/C=BR"
openssl pkcs12 -export -out certs/test.pfx -inkey certs/test.key -in certs/test.crt -passout pass:teste123

npx prisma generate
npx prisma migrate dev
npx prisma db seed            # fictitious customers, products and lots
DATABASE_URL="postgresql://revenueai:revenueai@localhost:55101/billing_test" npx prisma migrate deploy
npm run start:dev             # http://localhost:55102 · Swagger at /docs

# 3. Web app (another terminal)
cd apps/web
npm install
echo 'NEXT_PUBLIC_API_URL=http://localhost:55102' > .env.local
npm run dev -- -p 55103       # http://localhost:55103

# 4. Checks (in apps/api)
npm run lint && npm run typecheck && npm test && npm run test:e2e
```

The e2e tests use a fake model, so they need no API key, and they refuse to run against any database other than `billing_test`.

## Where AI helped and what I corrected

I built this with an AI coding assistant. It wrote much of the first draft of each piece, and I reviewed, tested and corrected it. These are four real cases from this project.

1. **The ICMS total was zero.**
   - **Symptom:** the item lines had ICMS, but the invoice total showed 0.
   - **Cause:** the NF-e library sums the product and invoice totals, but not the items' ICMS.
   - **Fix:** the builder sums the ICMS base and value itself and passes them to the totals (BR-19).
2. **`.optional()` breaks structured output.**
   - **Symptom:** making a field optional in the AI's Zod schema breaks the model's strict JSON output.
   - **Cause:** strict mode requires every key to be present.
   - **Fix:** every field is required and `.nullable()`. "Unknown" is `null`, never a missing key.
3. **The AI guessed the customer.**
   - **Symptom:** the eval showed "o Zé quer 10 sacos" assigned to "Zé Carlos", although two customers match.
   - **Cause:** the prompt let the model pick the most likely customer.
   - **Fix:** the prompt now asks when a name matches more than one customer ([ADR 005](docs/adr/005-ambiguous-customer-ask-dont-guess.md)). Ambiguity caught went from 33% to 100%.
4. **CORS failed only in production.**
   - **Symptom:** everything worked locally, but the live app couldn't reach the API.
   - **Cause:** the browser console showed `WEB_ORIGIN` set with a trailing slash. Origins are compared character by character, so `…vercel.app/` ≠ `…vercel.app`.
   - **Fix:** remove the slash.

## Limits

- **It does not transmit to SEFAZ.** It generates the NF-e XML, signs it, validates it against the official schema and **simulates** the authorization. Real issuance needs the company's A1 certificate and the real issuer behind the `Issuer` interface.
- **The tax rules are examples:** CFOP 5101 or 6101, ICMS 7% or 12%, and the bran's CST 40. Real rules depend on the company's tax setup and must come from its accountant.
- **The emitter, customers and products are fictitious.**
- **There is no login.** Anyone with the link can use the demo, and the LLM key has a low spending limit.
- **Orders come in as pasted text or a CSV.** WhatsApp and e-mail are not connected yet.

## Stack

| Area | Choice |
|---|---|
| Language | TypeScript everywhere, Node.js 22 |
| API | NestJS 12 (ESM) + Swagger |
| Database | PostgreSQL 17 + Prisma 7 |
| Validation | Zod 4: the same schema validates requests and AI output |
| AI | Vercel AI SDK 7 + OpenRouter (`gpt-4.1-mini`) |
| NF-e | node-sped-nfe, xmllint-wasm (XSD validation), @alexssmusica/node-pdf-nfe (DANFE) |
| Front end | Next.js 16 + Tailwind 4 |
| Tests | Vitest + Supertest against a real Postgres |
| CI | GitHub Actions |
| Deploy | Vercel (web), Railway (API, Docker), Neon (Postgres) |

The XML is validated against the official NF-e 4.00 schemas from the Portal Nacional da NF-e, package **PL_010h v1.03**, stored in [apps/api/schemas/nfe/](apps/api/schemas/nfe/).

## Repository layout

```
apps/api/      NestJS API: orders, AI interpreter, NF-e (build, sign, validate, issue, DANFE)
apps/web/      Next.js review and approval screen (in Brazilian Portuguese, the clerk's language)
docs/          C4 diagram and ADRs
features/      one spec per feature: business rules (BR-n) and acceptance criteria
tools/         scripts for repeated tasks (diagram rendering)
```

## Status

**Version 1 is complete:** order → AI draft → human approval → signed, XSD-valid NF-e XML and DANFE, deployed and tested in CI.

**Next:**
- orders from WhatsApp and e-mail;
- the ERP import file;
- AI observability.
