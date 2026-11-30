import { buildNfeXml, type NfeData } from './nfe-builder.js';
import { signNfe } from './sign.js';
import { validateNfe } from './validate-xsd.js';

// A customer in RS (interstate: CFOP 6101, ICMS 12%): two taxed rice items and exempt bran
const order: NfeData = {
  number: 1,
  customer: { cnpj: '39751108000151', name: 'MERCADO DO ZE LTDA', ie: null, state: 'RS', city: 'Pelotas', cityCode: '4314407' },
  items: [
    { code: 'ARZ-T1-FD30', name: 'ARROZ BRANCO TIPO 1 FARDO 6X5KG', ncm: '10063021', unit: 'FD', quantity: 40, unitPrice: 158, lot: 'L2611-11' },
    { code: 'ARZ-T1-SC50', name: 'ARROZ BRANCO TIPO 1 SACO 50KG', ncm: '10063021', unit: 'SC', quantity: 10, unitPrice: 235, lot: 'L2611-20' },
    { code: 'FARELO-SC40', name: 'FARELO DE ARROZ SACO 40KG', ncm: '23024000', unit: 'SC', quantity: 10, unitPrice: 48, lot: 'L2611-32' },
  ],
};

describe('NF-e XML', () => {
  it('is invalid without a signature (BR-20)', async () => {
    const result = await validateNfe(await buildNfeXml(order));

    expect(result.valid).toBe(false);
    expect(result.errors.join(' ')).toContain('Signature');
  });

  it('passes the official XSD when signed with the test certificate (BR-20)', async () => {
    const result = await validateNfe(await signNfe(await buildNfeXml(order)));

    expect(result).toEqual({ valid: true, errors: [] });
  });

  it('ICMS total equals the sum of the items (BR-19)', async () => {
    const xml = await buildNfeXml(order);

    const total = Number(/<ICMSTot>.*?<vICMS>([^<]+)<\/vICMS>/s.exec(xml)?.[1]);
    const items = [...xml.matchAll(/<ICMS00>.*?<vICMS>([^<]+)<\/vICMS>/gs)].map((m) => Number(m[1]));

    expect(total).toBeGreaterThan(0);
    expect(total).toBeCloseTo(items.reduce((a, b) => a + b, 0), 2);
  });
});