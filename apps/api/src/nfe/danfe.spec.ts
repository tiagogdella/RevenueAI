import { generateDanfe } from './danfe.js';
import { SimulatedIssuer } from './issuer.js';
import { buildNfeXml } from './nfe-builder.js';
import { signNfe } from './sign.js';

describe('DANFE', () => {
  it('is a PDF generated from the simulated nfeProc (BR-25)', async () => {
    const signed = await signNfe(
      await buildNfeXml({
        number: 1,
        customer: { cnpj: '39751108000151', name: 'MERCADO DO ZE LTDA', ie: null, state: 'RS', city: 'Pelotas', cityCode: '4314407' },
        items: [{ code: 'ARZ-T1-FD30', name: 'ARROZ BRANCO TIPO 1 FARDO 6X5KG', ncm: '10063021', unit: 'FD', quantity: 40, unitPrice: 158, lot: 'L2611-11' }],
      }),
    );

    const issued = await new SimulatedIssuer().issue(signed);
    const pdf = await generateDanfe(issued.xmlProc);

    expect(issued.authorized).toBe(true);
    expect(pdf.subarray(0, 4).toString()).toBe('%PDF'); // every PDF file starts with these 4 bytes
  });
});