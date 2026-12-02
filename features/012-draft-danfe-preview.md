# 012: DANFE preview of a draft

**Status:** Done

## Goal

Before approving, the billing clerk can open the draft **laid out as an NF-e** (a DANFE) and check it in the format they already know: customer, products, lot, prices, CFOP and taxes. Reading a DANFE is faster and safer than reading a list of fields. The preview must **never** be mistaken for an issued invoice.

## Scope

- `GET /orders/:id/preview-danfe` returns a PDF, built from the draft with **the same NF-e builder used at approval** (spec [009](009-nfe-xml-signature-xsd.md)).
- The PDF is clearly marked as a preview: **"PRÉVIA — NÃO É NF-e"**.
- A **Ver prévia da NF-e** button on each draft in the screen (spec [011](011-approval-screen.md)), which opens the PDF in a new tab.

## Business rules

- **BR-31, preview changes nothing:** opening a preview never takes stock, never uses an invoice number, never creates an invoice and never calls the issuer. It can be opened any number of times.
- **BR-32, never looks like an issued invoice:**
  - It is not signed and has no protocol.
  - The DANFE shows "PRÉVIA - NÃO É NF-e" in the protocol field, and a note in the additional information.
  - The library's own homologation watermark is also on it.
  - The number is shown as 0, because the real number is only assigned at approval (BR-15).
- **BR-33, what you see is what gets issued:** the preview uses the same builder and the same tax rules as approval. The only fields that change at approval are the number, the access key, the issue date and the protocol.
- **BR-34, same gate as approval:** a draft without a customer has no preview (422), because an NF-e needs a recipient. On the screen, the button is disabled, like **Aprovar** (BR-28). An item without a lot still shows, without the lot line.

## Non-goals

- Editing the draft from the preview.
- Saving or caching the preview PDF. It is generated on each request.
- A preview of the XML.

## Contract

**`GET /orders/:id/preview-danfe`**

| Case | Response |
|---|---|
| Draft with a customer | 200 `application/pdf`, `inline` (opens in the browser) |
| Order doesn't exist | 404 |
| Order is not a `DRAFT` (already approved) | 409. For an approved order, use `/invoices/:id/danfe` |
| No customer | 422 |

**Files**

- `apps/api/src/nfe/nfe-builder.ts`: an optional `additionalInfo` (`infCpl`), used only by the preview.
- `apps/api/src/nfe/preview.ts`: `previewProc(xml)` wraps the **unsigned** NF-e in an `nfeProc`. Its `protNFe` carries "PRÉVIA - NÃO É NF-e" where the protocol number would be. This exists only because the DANFE library requires a `protNFe`, since it reads the access key from it.
- `OrdersService.previewDanfe(id)`: load the draft, `toNfeData(0, …)`, `buildNfeXml`, `previewProc`, `generateDanfe`.
- `OrdersController`: `GET :id/preview-danfe` returns a `StreamableFile`.
- `apps/web/src/app/page.tsx`: a **Ver prévia da NF-e** link-button on each draft card.

## Acceptance criteria

**Automated** (`npm run test:e2e`)

- [x] *(BR-31)* Given a draft, when I call `GET /orders/:id/preview-danfe`, then I get 200 `application/pdf` (the body starts with `%PDF`), the lot balance is unchanged and no invoice exists.
- [x] *(BR-34)* Given a draft without a customer, then the preview returns 422.

**Manual**

- [x] *(BR-32)* The preview opens in a new tab and shows "PRÉVIA - NÃO É NF-e" in the protocol field and the preview note in the additional information, with number 0.
- [x] *(BR-33)* The preview's customer, products, lot, prices, CFOP and ICMS match the DANFE issued after approving the same draft.
- [x] *(BR-34)* On the screen, **Ver prévia da NF-e** is disabled for a draft without a customer.
- [x] An already approved order returns 409.

## Notes

- **Between preview and approval the lot can lose balance** (another approval). The approval re-checks it (BR-12) and the screen shows the 409. The preview is a snapshot, not a reservation.
- **No watermark overlay:** `@alexssmusica/node-pdf-nfe` flushes the pages before returning the document, so text drawn afterwards never reaches the PDF (tested). The mark goes inside the fields the DANFE prints, and the library adds its homologation watermark by itself.
- Since the preview is not signed, it never passes the XSD. That is intended: it is never validated and never sent anywhere.
