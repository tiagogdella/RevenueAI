# 008: Approval in one transaction (`POST /orders/:id/approve`)

**Status:** Done

## Goal

A person approves a draft. In **one database transaction** the system:

1. Marks the order `APPROVED`.
2. Takes the quantities out of the lots.
3. Creates the invoice.

If any part fails, nothing changes. This is the rule that costs money if it breaks: selling the same rice twice.

## Scope

- `POST /orders/:id/approve`.
- Lot balances are reduced with a **conditional UPDATE** (`WHERE balance >= quantity`), so the database itself prevents a negative balance, even with two approvals at the same time.
- Invoice numbering is sequential per series.
- The NF-e document comes from an `NfeGenerator` interface, injected by Nest. For now it uses a **temporary implementation** that returns a placeholder XML and a unique 44-digit key. The NF-e step replaces it with the real XML: built, signed, XSD-validated and issued through the `Issuer` ([ADR 002](../docs/adr/002-simulated-issuer.md)).
- **Test infrastructure:** a `billing_test` database, an e2e Vitest config and Supertest against the real Postgres.

## Business rules

- **BR-11, all or nothing:** status change, lot reductions and the invoice happen in one transaction. A failure in any step rolls back all of them.
- **BR-12, balance never negative:** the check is in the `UPDATE ... WHERE balance >= quantity`. It is never "read the balance, check it in code, then write".
- **BR-13, approve once:** the status changes only `WHERE status = 'DRAFT'`. A second approval gets 409.
- **BR-14, ready to approve:** the order needs a customer, at least one item, and a lot on every item. Otherwise it gets 422 and nothing changes.
- **BR-15, invoice numbers:** next number = highest number in the series + 1. The `@@unique([series, number])` constraint is the safety net: if two approvals collide, one gets 409 ("try again") instead of a duplicate number.

## Non-goals

- The real NF-e: XML, signature, XSD, DANFE and `Issuer`. That is the NF-e step, which replaces `NfeGenerator`'s temporary implementation.
- Rejecting a draft (`REJECTED`) and editing a draft before approval.
- Exporting to the ERP.

## Contract

**`POST /orders/:id/approve`**, no body. Responds **201** with the created invoice:

```json
{ "id": 1, "series": 1, "number": 1, "accessKey": "0010000…0001", "orderId": 12, "issuedAt": "…" }
```

| Case | Status |
|---|---|
| Order doesn't exist | 404 |
| No customer, no items, or an item without a lot | 422 |
| Already approved or rejected | 409 |
| A lot doesn't have enough balance (now) | 409 |
| Invoice number collision | 409 |

**Interface** (`src/invoices/nfe-generator.ts`):

```ts
export const NFE_GENERATOR = Symbol('NFE_GENERATOR');
export interface NfeGenerator {
  generate(input: { series: number; number: number; order: OrderWithItems }): Promise<{ accessKey: string; xml: string }>;
}
```

**Test setup**

- Database `billing_test` on the same Docker Postgres, migrated with `prisma migrate deploy`.
- `vitest.config.e2e.ts`: loads `dotenv/config`, `testTimeout: 20000`, `fileParallelism: false`, and `DATABASE_URL` pointing to `billing_test`.
- The LLM is replaced with `overrideProvider(LLM).useValue(fakeModel)`. Tests check the business rule, not the AI.
- Each test starts from a clean database (`TRUNCATE … RESTART IDENTITY`) with its own customer, product and lot (balance 100).

## Acceptance criteria

Automated: `npm run test:e2e` against `billing_test`.

- [x] *(BR-11)* Given a draft for 40 from a lot with 100, when I approve it, then I get 201, the balance is 60, the order is `APPROVED` and invoice number 1 exists.
- [x] *(BR-13)* Given an approved order, when I approve it again, then I get 409 and the balance stays 60.
- [x] *(BR-12)* Given two drafts for 70 from a lot with 100, when both are approved **at the same time**, then the statuses are `[201, 409]`, the balance is 30 and exactly 1 invoice exists.
- [x] *(BR-14)* Given a draft without a customer, when I approve it, then I get 422 and the order is still `DRAFT`.
- [x] *(BR-12)* **Mutation check (manual):** remove `balance: { gte: … }` from the UPDATE and rerun. The concurrency test **must fail**. This proves the test catches the bug.

**Bonus:** now that test infrastructure exists, implement the 3 automated criteria of spec [005](005-order-interpretation.md).

## Notes

- **Why the conditional UPDATE works:** Postgres locks the lot row on the first `UPDATE`. The second approval waits, then **re-checks the `WHERE`** against the committed balance (30 < 70) and updates 0 rows. `count === 0` becomes a 409. Reading first and writing later lets both approvals read 100, and both pass.
- `prisma.$transaction(async (tx) => …, { timeout: 15000 })`: everything inside must use `tx`, not `this.prisma`, or it runs outside the transaction.
- The temporary `NfeGenerator` must not pretend to be real: its XML is `<pendingNfe/>`, so nobody mistakes it for an NF-e.
