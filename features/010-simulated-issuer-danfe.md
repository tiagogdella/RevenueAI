# 010: Simulated issuer and DANFE PDF

**Status:** Done

## Goal

Approving an order produces a **real NF-e flow**:

1. Build the XML (spec [009](009-nfe-xml-signature-xsd.md)), sign it and validate it against the XSD.
2. **Issue** it through the `Issuer` interface. Today the issuer is a simulated SEFAZ.
3. Store the authorized XML with its protocol (`nfeProc`).

The DANFE (the printable PDF of the NF-e) is generated from that `nfeProc`. The `Issuer` isolates the one thing we can't do without the company: talk to the SEFAZ ([ADR 002](../docs/adr/002-simulated-issuer.md)).

## Scope

- `Issuer` interface, `ISSUER` token and `SimulatedIssuer`. It returns the same shape as the SEFAZ (`protNFe` with `cStat 100`), clearly marked **SIMULADO**.
- Approval (spec [008](008-approval-transaction.md)) now runs **build → sign → validate XSD → issue** inside the same transaction. This replaces the temporary `PendingNfeGenerator`, which gets deleted along with `nfe-generator.ts`.
- The invoice stores the `nfeProc` XML, the protocol number and a status.
- `GET /invoices/:id/xml` and `GET /invoices/:id/danfe`.
- DANFE with `@alexssmusica/node-pdf-nfe@1.3.1` (MIT, pdfkit, no native dependency).

## Business rules

- **BR-23, SEFAZ only through `Issuer`:** nothing else talks to the SEFAZ. Swapping `SimulatedIssuer` for a real one is one line in the module.
- **BR-24, issuing is part of approval:** if the XML fails the XSD or the issuer doesn't authorize it, the **whole approval rolls back**. The order stays `DRAFT`, no stock is taken and no invoice is created. This extends BR-11.
- **BR-25, invoice = `nfeProc`:** the invoice stores the NF-e **plus** its protocol (`<nfeProc>`), never the bare NF-e. The DANFE is generated only from an `nfeProc`.
- **BR-26, no fiscal value:** in homologation (`tpAmb = 2`) the DANFE says it has no fiscal value, and the protocol says SIMULADO. It must never look like a real authorized invoice.

## Non-goals

- `FocusNfeIssuer` or any real transmission. It needs a homologation certificate from the company.
- Cancelling an invoice, correction letters, and emailing the DANFE.
- The review and approval web screen (next spec).

## Contract

**Issuer** (`apps/api/src/nfe/issuer.ts`)

```ts
export type IssueResult = { authorized: boolean; protocol: string | null; reason: string; xmlProc: string };
export interface Issuer { issue(signedXml: string): Promise<IssueResult>; }
export const ISSUER = Symbol('ISSUER');
export class SimulatedIssuer implements Issuer { … }
```

**DANFE** (`apps/api/src/nfe/danfe.ts`): `generateDanfe(xmlProc: string): Promise<Buffer>`.

**Approval** (`OrdersService.approve`), inside the transaction, after the lot balances are taken:

1. `buildNfeXml(order → NfeData)`
2. `signNfe`
3. `validateNfe`. If invalid, 422 with the XSD errors.
4. `issuer.issue`. If not authorized, 422 with the reason.
5. Create the invoice with `accessKey` taken from the signed XML (`Id="NFe…"`), `xml = xmlProc`, `protocol` and `status`.

**Schema** (`Invoice`), migration `add_invoice_protocol_status`:

- `protocol String`
- `status InvoiceStatus @default(SIMULATED_AUTHORIZED)`
- New enum `InvoiceStatus { SIMULATED_AUTHORIZED }`. Real statuses come with a real issuer.

**Endpoints** (`apps/api/src/invoices/invoices.controller.ts`)

| Route | Response |
|---|---|
| `GET /invoices/:id/xml` | 200 `application/xml`: the `nfeProc` |
| `GET /invoices/:id/danfe` | 200 `application/pdf` (`StreamableFile`), opens in the browser |
| Either, invoice doesn't exist | 404 |

**Module:** `{ provide: ISSUER, useClass: SimulatedIssuer }` in `OrdersModule`.

## Acceptance criteria

**Automated**

- [x] *(BR-25)* `npm test`: given a built, signed and simulated-issued NF-e, `generateDanfe(xmlProc)` returns a PDF (the buffer starts with `%PDF`).
- [x] *(BR-24, BR-25)* `npm run test:e2e`: the 4 approval tests from spec 008 still pass with the real NF-e flow, and the approved invoice's `xml` contains `<nfeProc` and `<cStat>100</cStat>`.

**Manual** (curl and the browser):

- [x] Given an approved order, `GET /invoices/1/xml` returns the `nfeProc`, with the NF-e and `protNFe`.
- [x] *(BR-26)* `GET /invoices/1/danfe` opens in the browser with the access key, the barcode, the SIMULADO protocol and the homologation "sem valor fiscal" mark.
- [x] `GET /invoices/999/danfe` returns 404.

## Notes

- `gerarPDF` expects the **`nfeProc`** (`<NFe>` + `<protNFe>`), not the bare NF-e. Otherwise you get `Cannot read properties of undefined (reading 'NFe')`.
- `gerarPDF` already calls `doc.end()`. Don't call it again (`ERR_STREAM_PUSH_AFTER_EOF`); just collect the `data` and `end` events.
- In homologation, the recipient's name comes out as "NF-E EMITIDA EM AMBIENTE DE HOMOLOGACAO - SEM VALOR FISCAL". That is `node-sped-nfe` following the rule, and it is correct.
- Signing calls the system `openssl` while the transaction holds the lot row locks (about 1 s). That is acceptable at 10–30 invoices a day. The transaction timeout stays at 15 s.
- Routes are in English (`/invoices`), like the rest of the API. The web screen links to `/invoices/:id/danfe`.
