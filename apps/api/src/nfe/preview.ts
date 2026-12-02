import { accessKeyOf } from './issuer.js';

export const PREVIEW_NOTE =
  'PRÉVIA PARA CONFERÊNCIA - NÃO É NF-e. Número, chave e protocolo são definidos na aprovação.';

// Wraps an UNSIGNED NF-e in an nfeProc only because the DANFE library needs a protNFe (it reads the key there).
// Where the protocol number would be, it says this is a preview: nothing here was issued (BR-32).
export function previewProc(unsignedXml: string): string {
  const accessKey = accessKeyOf(unsignedXml) ?? '';
  const nfe = unsignedXml.replace(/^<\?xml[^>]*>/, '');
  const prot =
    `<protNFe versao="4.00"><infProt><tpAmb>2</tpAmb><verAplic>PREVIA</verAplic><chNFe>${accessKey}</chNFe>` +
    `<dhRecbto></dhRecbto><nProt>PRÉVIA - NÃO É NF-e</nProt><digVal></digVal>` +
    `<cStat>0</cStat><xMotivo>PRÉVIA - NÃO É NF-e</xMotivo></infProt></protNFe>`;
  return `<?xml version="1.0" encoding="UTF-8"?><nfeProc xmlns="http://www.portalfiscal.inf.br/nfe" versao="4.00">${nfe}${prot}</nfeProc>`;
}