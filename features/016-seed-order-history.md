# 016: Order history in the seed

**Status:** In progress

## Goal

The synthetic data also includes **past approved orders**, so a fresh database behaves like a mill that has been selling for a while. The history rule (BR-8, last approved price) then works from the first run. "Manda 40 fardos de 30 pro mercado do Zé, mesmo preço" gets the customer's negotiated price, not the list price plus a question.

## Scope

- `apps/api/prisma/seed.ts` creates about **12 approved orders**, written by hand, after the customers, products and lots.
  - Every customer has at least 1 order.
  - Several orders have more than 1 item.
  - The prices are **negotiated**, a little different from the list price. That way the demo shows the price coming from history.
  - The message text is the way customers write on WhatsApp.
  - The dates are fixed, in the past (October and November 2026).
- The final log line also counts the orders.

## Business rules

- **BR-35, history is before the system:** these orders were invoiced in the ERP before RevenueAI existed.
  - They are `APPROVED` and have **no `Invoice` row**, because the system never issued them.
  - Invoice numbering still starts at 1.
- **BR-36, history doesn't take stock:** the seed's lot balances are already the current stock, so the history orders never reduce them.
- **BR-37, repeatable:** the orders are a fixed list, not random. They are created **after** the lots, so the existing faker sequence is unchanged: same CNPJs, same balances, same dates as today. The eval depends on that.

## Non-goals

- Draft orders in the seed. The screen starts empty, and the demo creates its own drafts.
- Invoices (XML) for the history.
- Random volume, such as hundreds of orders.

## Contract

**Each history order:**

| Field | Value |
|---|---|
| `channel` | `WHATSAPP`, `EMAIL` or `SPREADSHEET` |
| `status` | `APPROVED` |
| `originalText` | the customer's message |
| `customerId` | a seed customer |
| `createdAt` | a fixed date in October or November 2026 |

**Each item:**

| Field | Value |
|---|---|
| `productId` | a seed product |
| `lotId` | that product's first lot |
| `quantity` | the quantity in the message |
| `unitPrice` | the negotiated price |

**Example:** mercado do Zé, `ARZ-T1-FD30` at **R$ 152,00**, where the list price is R$ 158,00.

## Acceptance criteria

- [x] `npx prisma db seed` logs 8 customers, 12 products, 36 lots and about 12 orders, and running it twice gives the same data.
- [x] *(BR-37)* The customers' CNPJs and the lot balances are the same as before this change.
- [x] *(BR-35)* After the seed, `Invoice` is empty, and the first approval creates invoice 1.
- [x] *(BR-8)* On the screen, "manda 40 fardos de 30 pro mercado do Zé, mesmo preço" becomes a draft at R$ 152,00, with no price question.
- [x] `npm run test:e2e` still passes, because the tests build their own data.
- [ ] Neon has the history too: the SQL export is run again in its SQL Editor.

## Notes

- **Re-seeding Neon wipes it, test invoices included.** That's fine: it only has demo data. Use the same method as spec 014: seed a temporary local database, export it with `pg_dump --data-only --inserts`, and run it in Neon's SQL Editor. This time it starts with a `TRUNCATE … RESTART IDENTITY CASCADE`, and the inserts go in foreign-key order: Customer, Product, Lot, Order, OrderItem.
