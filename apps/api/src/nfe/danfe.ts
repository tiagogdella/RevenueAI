import { gerarPDF } from '@alexssmusica/node-pdf-nfe';

// Takes the authorized XML (<nfeProc>) and returns the DANFE PDF in memory (BR-25)
export async function generateDanfe(xmlProc: string): Promise<Buffer> {
  const doc = await gerarPDF(xmlProc, { cancelada: false });
  const chunks: Buffer[] = [];

  return new Promise((resolve, reject) => {
    // gerarPDF already calls doc.end(): we only collect the stream
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
  });
}