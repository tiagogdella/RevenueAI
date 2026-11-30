import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { validateXML } from 'xmllint-wasm';

// Folder with the official schema files
const DIR = process.env.NFE_SCHEMAS_DIR ?? join(process.cwd(), 'schemas/nfe');
let xsds: { fileName: string; contents: string }[] | null = null; // read once, reused

export async function validateNfe(xml: string): Promise<{ valid: boolean; errors: string[] }> {
  xsds ??= readdirSync(DIR)
    .filter((f) => f.endsWith('.xsd'))
    .map((f) => ({ fileName: f, contents: readFileSync(join(DIR, f), 'utf8') }));

  const main = xsds.find((f) => f.fileName === 'nfe_v4.00.xsd');
  if (!main) throw new Error(`nfe_v4.00.xsd not found in ${DIR}`);

  // preload: the main XSD imports the other 4
  const result = await validateXML({ xml: { fileName: 'nfe.xml', contents: xml }, schema: main, preload: xsds });
  return { valid: result.valid, errors: result.errors.map((e) => e.rawMessage) };
}