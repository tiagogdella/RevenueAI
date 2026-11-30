# 007: Draft order (`POST /orders`, `GET /orders/drafts`)

**Status:** In progress

## Goal

Turn a customer message into a **draft order** saved in the database. The draft is filled with a customer, products, a lot and a price for each item, plus the questions a person must answer before approving. This is the "AI fills it, a human checks it" step ([ADR 003](../docs/adr/003-human-approval.md)).

## Scope

- `POST /orders`: interprets the text (spec [005](005-order-interpretation.md)) and saves a `DRAFT` order with its items. This replaces the current "save raw text" behavior.
- For each item, the draft picks a **lot** and a **price** following the rules below.
- The questions from the AI and from these rules are **saved** on the order, so the UI can show them later.
- `GET /orders/drafts`: lists the drafts waiting for review.
- Schema change: `Order.questions String[]`.

## Business rules

- **BR-6, lot (FEFO, first expired, first out):** the draft picks the lot of that product **with enough balance** that **expires first**. An empty lot is never picked.
- **BR-7, no lot with enough balance:** the item is still created with `lotId = null`, and a question is added. Lots are never split.
- **BR-8, price, in this order:**
  1. The price stated in the message.
  2. The last **approved** price for the same customer and product.
  3. The product's base price, plus a question ("no price history, list price used"). This applies to "mesmo preço" with no history.
- **BR-9, drafts don't touch stock:** creating a draft never changes any lot balance. Only approval does (spec 008).
- **BR-10, unknown product:** an item whose `productCode` is `null` is not saved. Its question stays on the order.

## Non-goals

- Editing a draft: changing the customer, lot or price. That is a later step with the UI.
- Taxes, carrier and freight from history ([ADR 004](../docs/adr/004-defaults-from-history.md)): agent step.
- Splitting one item across several lots.
- Recording the source of each field ("price from history"). Later, with the UI.

## Contract

**`POST /orders`**

```json
{ "text": "manda 40 fardos de 30 pro mercado do Zé, mesmo preço", "channel": "TEXT" }
```

`channel` is optional and defaults to `TEXT`. The response is **201** with the saved draft:

```json
{
  "id": 12, "status": "DRAFT", "channel": "TEXT", "customerId": 1,
  "originalText": "manda 40 fardos ...",
  "questions": [],
  "items": [{ "id": 30, "productId": 4, "lotId": 10, "quantity": 40, "unitPrice": "158.00",
              "product": { "code": "ARZ-T1-FD30", "...": "..." }, "lot": { "code": "L2611-10", "...": "..." } }]
}
```

| Case | Status |
|---|---|
| Invalid body | 400, the LLM is not called |
| LLM fails | 502, **nothing is saved** |

**`GET /orders/drafts`**: **200** with the `DRAFT` orders, newest first, including customer, items, product and lot.

**Schema:** `Order.questions String[] @default([])`, migration `add_order_questions`.

**Files:** `src/orders/orders.service.ts` (`createDraft`, `listDrafts`) and `orders.controller.ts`.

## Acceptance criteria

Automated: Supertest against the `billing_test` database, with a fake model (spec 008 sets up the test infrastructure).

- [ ] *(BR-6)* Given lots A (balance 100, expires in March) and B (balance 100, expires in January), when a draft for 40 units is created, then the item uses lot B.
- [ ] *(BR-6)* Given the lot that expires first has balance 0, then the draft skips it.
- [ ] *(BR-7)* Given no lot has 40 units, then the item has `lotId = null` and `questions` explains it.
- [ ] *(BR-8)* Given the message has no price and the customer has an approved order for that product at 150, then `unitPrice = 150`.
- [ ] *(BR-8)* Given no price and no history, then `unitPrice` is the base price and a question is added.
- [ ] *(BR-9)* After creating a draft, every lot balance is unchanged.
- [ ] Given the model fails, then I get 502 and the number of orders in the database is unchanged.
- [ ] `GET /orders/drafts` returns only `DRAFT` orders.

## Notes

- The LLM call happens **before** anything is written. If it fails, there is nothing to roll back.
- The lot is picked at draft time but **re-checked at approval** with `balance >= quantity` (spec 008). Between the two moments, another approval may have used the stock.
