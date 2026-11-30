import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Tools } from 'node-sped-nfe';
import { EMITTER } from './emitter.js';

// The .pfx is a file locally (CERT_PFX_PATH) or base64 in an env var on the deploy (CERT_PFX_BASE64)
function pfxPath(): string {
  const base64 = process.env.CERT_PFX_BASE64;
  if (base64) {
    const path = join(mkdtempSync(join(tmpdir(), 'cert-')), 'cert.pfx');
    writeFileSync(path, Buffer.from(base64, 'base64'), { mode: 0o600 }); // only this user can read it
    return path;
  }
  const path = process.env.CERT_PFX_PATH;
  if (!path) throw new Error('Set CERT_PFX_PATH (local) or CERT_PFX_BASE64 (deploy)');
  return path;
}

let tools: Tools | null = null; // created once, reused

export async function signNfe(xml: string): Promise<string> {
  const password = process.env.CERT_PASSWORD;
  if (!password) throw new Error('CERT_PASSWORD is not set');

  tools ??= new Tools(
    {
      mod: '55', UF: EMITTER.ender.UF, tpAmb: 2, versao: '4.00', CNPJ: EMITTER.CNPJ,
      xmllint: 'xmllint', CSC: '', CSCid: '', timeout: 30, openssl: null, CPF: '', // required by the lib's types; unused for signing
    },
    { pfx: pfxPath(), senha: password },
  );
  return tools.xmlSign(xml);
}