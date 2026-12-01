# 011: Review and approval screen (Next.js)

**Status:** Done

## Goal

A web screen where the billing clerk pastes a message or uploads a spreadsheet, reviews each draft next to the original text, and approves it to issue the NF-e, with a link to the DANFE. This is what turns the API into something the clerk would actually use day to day ([ADR 003](../docs/adr/003-human-approval.md)).

## Scope

- New app `apps/web`: Next.js 16 (App Router, TypeScript, Tailwind, ESLint), created with `create-next-app@16.4.6`. Its nested `.git` is removed, because the repository is the root one.
- One page, `src/app/page.tsx`, a `"use client"` component that calls the API at `NEXT_PUBLIC_API_URL`.
- **Paste a message** → `POST /orders` → the draft appears in the list.
- **Upload a CSV** → each line becomes a `POST /orders` with `channel: "SPREADSHEET"`.
- **Draft list** (`GET /orders/drafts`). Each draft shows:
  - the original text
  - the customer
  - the items, each with product, quantity, lot (with balance) and price
  - the AI's questions
  - the **Aprovar e emitir NF-e** button
- **Approve** (`POST /orders/:id/approve`): shows "Nota N emitida" with a link to `/invoices/:id/danfe`.
- A **yellow notice** shows the AI's questions and the API's errors (409 balance, 422 customer).
- **Language:** everything on screen is in Brazilian Portuguese, the billing clerk's language: labels, buttons, notices and messages. Code, identifiers and API routes stay in English.
- Ports: API on `55102`, web on `55103`. The API already allows CORS from `WEB_ORIGIN`, which defaults to `http://localhost:55103`.

## Business rules

- **BR-27, check before approving:** the original text is always shown **next to** what the AI understood. The clerk compares the two before approving.
- **BR-28, no customer, no approval:** a draft without an identified customer has the Approve button **disabled**.
- **BR-29, nothing silent:** AI questions and API errors always appear in the yellow notice. An error never fails silently.
- **BR-30, spreadsheet:** a `.csv` file with a header row. Each line after it is one order, written `customer;message` (e.g. `Boa Compra;10 fardos de 30`), and is sent as the text `Boa Compra: 10 fardos de 30`. Empty lines are skipped.

## Non-goals

- Editing a draft (changing the customer, lot or price) and rejecting a draft.
- A DANFE preview of the draft before approval, marked "PRÉVIA — NÃO É NF-e": spec 012.
- Login and users.
- Deploying to Vercel. Production only needs `NEXT_PUBLIC_API_URL` on Vercel and `WEB_ORIGIN` on the API.
- Automated UI tests. The checks here are lint, build and manual use.

## Contract

**API used**

| Action | Call |
|---|---|
| Load drafts | `GET /orders/drafts` |
| Paste a message | `POST /orders` `{ "text": "…" }` |
| CSV line | `POST /orders` `{ "text": "Customer: message", "channel": "SPREADSHEET" }` |
| Approve | `POST /orders/:id/approve` → invoice `{ id, number, … }` |
| DANFE link | `GET /invoices/:id/danfe` (opens the PDF) |

**Fields read from a draft:** `id`, `originalText`, `questions[]`, `customer.name | null`, `items[].quantity`, `items[].unitPrice`, `items[].product.{code, name, unit}` and `items[].lot.{code, balance} | null`.

**Files**

```
apps/web/
  .env.local        NEXT_PUBLIC_API_URL=http://localhost:55102  (not committed)
  src/app/layout.tsx  page title
  src/app/page.tsx    the screen
```

**Run:** `npm run dev -- -p 55103`. Check: `npm run lint && npm run build`.

## Acceptance criteria

All manual, with the API and the database running:

- [x] `npm run lint && npm run build` pass, and the build lists `/` as static (`○ /`).
- [x] *(BR-27)* Given I paste "manda 40 fardos de 30 pro mercado do Zé" and click **Ler pedido**, then the draft appears with the original text next to the customer, item, lot and price.
- [x] *(BR-28, BR-29)* Given "o Zé quer 10 sacos de 50" (ambiguous customer), then the AI's question appears in the yellow notice and **Aprovar e emitir NF-e** is disabled.
- [x] Given I click **Aprovar e emitir NF-e** on a draft with a customer, then "Nota N emitida" appears with a DANFE link that opens the PDF, and the draft leaves the list.
- [x] *(BR-30)* Given a CSV with a header and 2 order lines, when I upload it, then 2 drafts appear.
- [x] *(BR-29)* Given the API rejects an approval (e.g. 409, the lot no longer has the balance), then its message appears in the yellow notice.
- [x] The page loads the drafts with no CORS error in the browser console.

## Notes

- `NEXT_PUBLIC_*` variables are **baked in at build time**. After changing one, restart `npm run dev` or redeploy.
- CORS errors mean the page's origin isn't the API's `WEB_ORIGIN`. In production, set `WEB_ORIGIN` on the API to the Vercel URL.
- API error messages are in English (developer-facing). The screen shows a Portuguese message for each status (409, 422, 502) and keeps the API's detail below it.
