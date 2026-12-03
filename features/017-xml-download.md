# 017: Download the NF-e XML

**Status:** In progress

## Goal

After approving, the billing clerk can **download the XML** of the NF-e, next to the DANFE link. The XML is the legal document: it is what goes to the customer and the accountant, and later to the ERP.

## Scope

- `GET /invoices/:id/xml` answers with `Content-Disposition: attachment`, so the browser saves the file instead of showing it.
- On the screen, the approval notice shows **Baixar XML** next to **Abrir DANFE**.

## Business rules

- **BR-38, the file is the `nfeProc`:** the download is exactly what is stored, the signed NF-e plus its protocol (BR-25), with nothing rebuilt.
- **BR-39, standard file name:** `<access key>-procNFe.xml`, the name accounting and ERP systems expect.

## Non-goals

- An XML link for orders approved in earlier sessions. There is no invoice list screen yet.
- Downloading several XMLs at once, or a ZIP.
- An XML for the draft preview. That is already a non-goal in spec 012.

## Contract

**`GET /invoices/:id/xml`**

| Case | Response |
|---|---|
| The invoice exists | 200 `application/xml`, `Content-Disposition: attachment; filename="<accessKey>-procNFe.xml"` |
| It doesn't exist | 404 |

**Files**

- `apps/api/src/invoices/invoices.controller.ts`: return a `StreamableFile` with `disposition: attachment`.
- `apps/web/src/app/page.tsx`: `Notice` gets an `xmlUrl`, and the notice shows a **Baixar XML** link.
- `apps/api/test/approve.e2e-spec.ts`: one test.

Why a header and not `<a download>`: the browser ignores the `download` attribute for links to another origin (Vercel → Railway). Only the server's header makes it a download.

## Acceptance criteria

**Automated** (`npm run test:e2e`)

- [x] *(BR-38, BR-39)* After approving, `GET /invoices/:id/xml` returns 200, its `content-disposition` contains `attachment` and `-procNFe.xml`, and the body contains `<nfeProc` and `<cStat>100</cStat>`.

**Manual**

- [x] After approving on the screen, **Baixar XML** appears next to **Abrir DANFE**, and clicking it saves `<chave>-procNFe.xml`.
- [x] The saved file opens in an editor and is the `nfeProc`, with the signature and the protocol.
- [ ] It works on the live app, Vercel to Railway.
