import { Make } from 'node-sped-nfe';
import { EMITTER } from './emitter.js';
import { taxRule } from './tax-rules.js';

export type NfeData = {
  number: number;
  customer: { cnpj: string; name: string; ie: string | null; state: string; city: string; cityCode: string };
  items: { code: string; name: string; ncm: string; unit: string; quantity: number; unitPrice: number; lot: string | null }[];
};

const r2 = (n: number) => Math.round(n * 100) / 100; // money: 2 decimals

// Builds the NF-e 4.00 XML (not signed yet) from an approved order
export async function buildNfeXml(d: NfeData, now = new Date(), additionalInfo?: string): Promise<string> {
  const nfe = new Make();
  nfe.tagInfNFe({ Id: null, versao: '4.00' });

  const sameState = d.customer.state === EMITTER.ender.UF;
  nfe.tagIde({
    cUF: EMITTER.cUF,
    cNF: String((d.number * 7919) % 1e8).padStart(8, '0'), // random-looking code that is part of the access key
    natOp: 'VENDA DE PRODUCAO DO ESTABELECIMENTO',
    mod: 55, serie: 1, nNF: d.number, dhEmi: nfe.formatData(now),
    tpNF: 1, idDest: sameState ? 1 : 2, cMunFG: EMITTER.ender.cMun,
    tpImp: 1, tpEmis: 1, cDV: 0,
    tpAmb: 2, // BR-21: 2 = homologation (test)
    finNFe: 1, indFinal: 0, indPres: 9, procEmi: 0,
    verProc: 'revenueai 1.0', // max 20 characters in the XSD
  });

  nfe.tagEmit({ CNPJ: EMITTER.CNPJ, xNome: EMITTER.xNome, xFant: EMITTER.xFant, IE: EMITTER.IE, CRT: EMITTER.CRT });
  nfe.tagEnderEmit(EMITTER.ender);

  nfe.tagDest({
    CNPJ: d.customer.cnpj,
    xNome: d.customer.name,
    indIEDest: d.customer.ie ? 1 : 9, // 9 = customer without state registration
    ...(d.customer.ie ? { IE: d.customer.ie } : {}),
  });
  nfe.tagEnderDest({
    xLgr: 'RUA EXEMPLO', nro: '100', xBairro: 'CENTRO', // placeholder: we don't store addresses yet
    cMun: d.customer.cityCode, xMun: d.customer.city, UF: d.customer.state,
    CEP: '96000000', cPais: 1058, xPais: 'BRASIL',
  });

  const rules = d.items.map((i) => taxRule(i.ncm, EMITTER.ender.UF, d.customer.state));

  await nfe.tagProd(
    d.items.map((i, idx) => ({
      cProd: i.code, cEAN: 'SEM GTIN', xProd: i.name, NCM: i.ncm, CFOP: rules[idx].cfop,
      uCom: i.unit, qCom: i.quantity, vUnCom: i.unitPrice, vProd: r2(i.quantity * i.unitPrice),
      cEANTrib: 'SEM GTIN', uTrib: i.unit, qTrib: i.quantity, vUnTrib: i.unitPrice, indTot: 1,
    })),
  );

  let vBC = 0;
  let vICMS = 0;
  d.items.forEach((i, idx) => {
    const base = r2(i.quantity * i.unitPrice);
    const { cst, icmsRate } = rules[idx];

    if (cst === '00') {
      const icms = r2((base * icmsRate) / 100);
      vBC += base;
      vICMS += icms;
      nfe.tagProdICMS(idx, { orig: 0, CST: '00', modBC: 3, vBC: base.toFixed(2), pICMS: icmsRate.toFixed(2), vICMS: icms.toFixed(2) });
    } else {
      nfe.tagProdICMS(idx, { orig: 0, CST: cst });
    }

    nfe.tagProdPIS(idx, { CST: '06' }); // BR-18: zero rate for rice and bran (Lei 10.925/2004)
    nfe.tagProdCOFINS(idx, { CST: '06' });

    if (i.lot) nfe.taginfAdProd(idx, { infAdProd: `LOTE ${i.lot}` }); // BR-22
  });

  // BR-19: the lib sums vProd and vNF but NOT the items' ICMS, so we pass the right totals
  nfe.tagTotal({ ICMSTot: { vBC: r2(vBC).toFixed(2), vICMS: r2(vICMS).toFixed(2) } });

  nfe.tagTransp({ modFrete: 0 }); // 0 = freight paid by the seller
  const vNF = r2(d.items.reduce((sum, i) => sum + i.quantity * i.unitPrice, 0));
  nfe.tagDetPag([{ indPag: 1, tPag: '15', vPag: vNF.toFixed(2) }]); // 15 = boleto, on credit

  // Free text printed in "Informações complementares" (used by the preview)
  if (additionalInfo) nfe.tagInfAdic({ infCpl: additionalInfo });
    
  return nfe.xml();
}