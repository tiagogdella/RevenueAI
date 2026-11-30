import { Injectable } from '@nestjs/common';
import type { NfeDocument, NfeGenerator, NfeInput } from './nfe-generator.js';

// TEMPORARY: the NF-e step replaces this with the real XML (built, signed, XSD-validated, issued).
@Injectable()
export class PendingNfeGenerator implements NfeGenerator {
  generate({ series, number }: NfeInput): Promise<NfeDocument> {
    // 44 digits, unique per series + number. NOT a real access key.
    const accessKey = String(series).padStart(3, '0') + String(number).padStart(41, '0');
    return Promise.resolve({ accessKey, xml: '<pendingNfe/>' });
  }
}