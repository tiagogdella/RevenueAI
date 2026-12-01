import { Injectable } from '@nestjs/common';

// SEFAZ transmission sits behind this interface (ADR 002, BR-23).
// Today: SimulatedIssuer. With a homologation certificate: a real issuer, nothing else changes.
export type IssueResult = { authorized: boolean; protocol: string | null; reason: string; xmlProc: string };

export interface Issuer {
  issue(signedXml: string): Promise<IssueResult>;
}

export const ISSUER = Symbol('ISSUER');

export function accessKeyOf(xml: string): string | null {
  return /Id="NFe(\d{44})"/.exec(xml)?.[1] ?? null;
}

// Answers in the SEFAZ format (protNFe, cStat 100), clearly marked SIMULADO (BR-26)
@Injectable()
export class SimulatedIssuer implements Issuer {
  issue(signedXml: string): Promise<IssueResult> {
    const accessKey = accessKeyOf(signedXml);
    if (!accessKey) {
      return Promise.resolve({ authorized: false, protocol: null, reason: 'XML has no access key', xmlProc: '' });
    }

    const protocol = `342${Date.now()}`.slice(0, 15); // 15 digits, like a real protocol number
    const receivedAt = `${new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 19)}-03:00`; // Brasília time
    const nfe = signedXml.replace(/^<\?xml[^>]*>/, '');
    const prot =
      `<protNFe versao="4.00"><infProt><tpAmb>2</tpAmb><verAplic>SIMULADO</verAplic><chNFe>${accessKey}</chNFe>` +
      `<dhRecbto>${receivedAt}</dhRecbto><nProt>${protocol}</nProt><digVal>SIMULADO</digVal>` +
      `<cStat>100</cStat><xMotivo>Autorizado o uso da NF-e (SIMULADO)</xMotivo></infProt></protNFe>`;

    // nfeProc = the NF-e + the authorization protocol (BR-25)
    const xmlProc =
      `<?xml version="1.0" encoding="UTF-8"?><nfeProc xmlns="http://www.portalfiscal.inf.br/nfe" versao="4.00">` +
      `${nfe}${prot}</nfeProc>`;
    return Promise.resolve({ authorized: true, protocol, reason: 'Authorized (SIMULATED)', xmlProc });
  }
}