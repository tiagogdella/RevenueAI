# 009: NF-e XML, test certificate and official XSD

**Status:** Done

## Goal

Turn an approved order into an **NF-e 4.00 XML**, sign it with a **test certificate**, and validate it against the **official XSD** inside Node. This goes everything up to the SEFAZ's door: without the company's CNPJ and A1 certificate we can't transmit, not even to homologation ([ADR 002](../docs/adr/002-simulated-issuer.md)).

## Scope

- Build the XML with `node-sped-nfe` (`Make`) from the order data.
- Tax rules for rice and bran: CFOP, ICMS, PIS and COFINS.
- A fictitious issuing company (the emitter).
- A self-signed test certificate (`.pfx`) and XML signing (`Tools.xmlSign`).
- XSD validation with `xmllint-wasm` (libxml2 compiled to WebAssembly: no Java, nothing to compile).
- The 5 official `.xsd` files in the repo, with the package version noted in the README.
- Unit tests with `npm test`.

## Business rules

- **BR-16, CFOP:** if the customer is in the emitter's state (SC), the CFOP is `5101`. Otherwise it is `6101`.
- **BR-17, ICMS (example rates):**
  - Rice: CST `00`, 7% inside the state and 12% between states.
  - Bran (NCM `23024000`): CST `40`, exempt.
- **BR-18, PIS/COFINS:** CST `06` (zero rate, Lei 10.925/2004) for rice and bran.
- **BR-19, ICMS totals:** `vBC` and `vICMS` in the totals are the sum of the items. We compute them, because `node-sped-nfe` adds up `vProd`/`vNF` but **not** the ICMS. The XSD doesn't check sums; the SEFAZ does.
- **BR-20, unsigned is invalid:** an NF-e is only valid when signed. The XSD requires `<Signature>`.
- **BR-21, test only:** homologation environment (`tpAmb = 2`), fictitious emitter, and a self-signed certificate. A real certificate or CNPJ never goes in the repo.
- **BR-22, lot on the invoice:** each item carries its lot in `infAdProd` (`LOTE L2611-11`).

## Non-goals

- Plugging the real XML into the approval: replacing `PendingNfeGenerator` (spec [008](008-approval-transaction.md)), and the `Issuer` / simulated issuer. That comes in a following step.
- Transmitting to the SEFAZ, and the DANFE PDF.
- The customer's real address and state registration (IE). The customer goes as "no IE" (`indIEDest = 9`), with a placeholder street.
- Correct tax rates for every state. The rates are **examples**, not tax advice.

## Contract

**Functions** (`apps/api/src/nfe/`)

| File | Function | Does |
|---|---|---|
| `emitter.ts` | `EMITTER` | Fictitious rice mill in SC (CNPJ `12345678000195`, IE, address, `cUF`, `CRT`) |
| `tax-rules.ts` | `taxRule(ncm, fromState, toState)` | → `{ cfop, cst, icmsRate }` (BR-16 to BR-18) |
| `nfe-builder.ts` | `buildNfeXml(data, now?)` | → unsigned XML string (BR-19, BR-22) |
| `sign.ts` | `signNfe(xml)` | → signed XML, using `Tools({ mod: '55', UF: 'SC', tpAmb: 2, versao: '4.00', CNPJ }, { pfx, senha })` |
| `validate-xsd.ts` | `validateNfe(xml)` | → `{ valid: boolean, errors: string[] }` against `nfe_v4.00.xsd` |
| `nfe.spec.ts` | | The 3 unit tests |

`buildNfeXml` input:

```ts
type NfeData = {
  number: number;
  customer: { cnpj: string; name: string; ie: string | null; state: string; city: string; cityCode: string };
  items: { code: string; name: string; ncm: string; unit: string; quantity: number; unitPrice: number; lot: string | null }[];
};
```

**Files and config**

- `apps/api/schemas/nfe/`: 5 files from the official package: `nfe_v4.00.xsd`, `leiauteNFe_v4.00.xsd`, `tiposBasico_v4.00.xsd`, `DFeTiposBasicos_v1.00.xsd` and `xmldsig-core-schema_v1.01.xsd`. Use the latest package from the Portal Nacional da NF-e (PL_010h v1.03). The fallback is the copy inside `node_modules/node-sped-nfe/schemas/`.
- `apps/api/certs/test.pfx`: self-signed, generated with `openssl`. `certs/` goes in `.gitignore`.
- `.env`:
  - `CERT_PFX_PATH=certs/test.pfx`
  - `CERT_PASSWORD=teste123`
  - or `CERT_PFX_BASE64` for the deploy, where there is no file.
  - `NFE_SCHEMAS_DIR` (optional, defaults to `schemas/nfe`).
- Pinned versions: `node-sped-nfe@1.2.52`, `xmllint-wasm@5.3.0`.

## Acceptance criteria

Automated (`npm test`, no database):

- [x] *(BR-20)* Given a built but **unsigned** XML, when it is validated, then it is invalid and the errors mention `Signature`.
- [x] *(BR-20)* Given the same XML **signed** with the test certificate, when it is validated, then it is valid with no errors.
- [x] *(BR-19)* Given an order with taxed rice and exempt bran, when the XML is built, then `ICMSTot/vICMS` equals the sum of the items' `vICMS`, and isn't `0.00`.

## Notes

- **Why sign even to validate:** the XSD itself requires `<Signature>`, so an unsigned NF-e never passes. That's why we need the self-signed certificate, for local tests only.
- XSD fields have a maximum length (e.g. `verProc` ≤ 20). The error message names the field and the limit.
- `node-sped-nfe` calls the system's `openssl` (through the `pem` package) to read the `.pfx`. A wrong password can **hang** instead of failing. Check `openssl version` and the password.
- Payment: `tPag = 15` (boleto), `indPag = 1` (on credit). Freight: `modFrete = 0`.
- The README gets a line with the schema package version.
