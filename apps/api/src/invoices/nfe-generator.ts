import type { Prisma } from '../generated/prisma/client.js';

export type OrderForInvoice = Prisma.OrderGetPayload<{
  include: { customer: true; items: { include: { product: true; lot: true } } };
}>;

export interface NfeInput {
  series: number;
  number: number;
  order: OrderForInvoice;
}

export interface NfeDocument {
  accessKey: string; // 44 digits
  xml: string;
}

export const NFE_GENERATOR = Symbol('NFE_GENERATOR');

export interface NfeGenerator {
  generate(input: NfeInput): Promise<NfeDocument>;
}