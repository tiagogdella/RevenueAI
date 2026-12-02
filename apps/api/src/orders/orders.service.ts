import { ConflictException, Inject, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { Channel, OrderStatus, Prisma, type Product } from '../generated/prisma/client.js';
import { accessKeyOf, ISSUER, type Issuer } from '../nfe/issuer.js';
import { buildNfeXml, type NfeData } from '../nfe/nfe-builder.js';
import { signNfe } from '../nfe/sign.js';
import { validateNfe } from '../nfe/validate-xsd.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { OrderInterpreterService } from './order-interpreter.service.js';
import { generateDanfe } from '../nfe/danfe.js';
import { PREVIEW_NOTE, previewProc } from '../nfe/preview.js';

// What every order response includes
const withDetails = { customer: true, items: { include: { product: true, lot: true } } } as const;
type OrderWithDetails = Prisma.OrderGetPayload<{ include: typeof withDetails }>;

@Injectable()
export class OrdersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly interpreter: OrderInterpreterService,
    @Inject(ISSUER) private readonly issuer: Issuer,
  ) {}

  async createDraft(text: string, channel: Channel) {
    // LLM first: if it fails (502), nothing has been written yet
    const interpreted = await this.interpreter.interpret(text);
    const questions = [...interpreted.questions];
    const items: Prisma.OrderItemUncheckedCreateWithoutOrderInput[] = [];

    for (const item of interpreted.items) {
      if (item.productCode === null) continue; // BR-10: its question is already in the list
      const product = await this.prisma.product.findUniqueOrThrow({ where: { code: item.productCode } });

      // BR-6: enough balance, expires first (FEFO). An empty lot never matches.
      const lot = await this.prisma.lot.findFirst({
        where: { productId: product.id, balance: { gte: item.quantity } },
        orderBy: { expiresAt: 'asc' },
      });
      if (!lot) {
        questions.push(`Nenhum lote de ${product.code} tem saldo para ${item.quantity} ${product.unit}.`); // BR-7
      }

      items.push({
        productId: product.id,
        lotId: lot?.id ?? null,
        quantity: item.quantity,
        unitPrice: await this.resolvePrice(interpreted.customerId, product, item.unitPrice, questions),
      });
    }

    // BR-9: a draft never touches lot balances
    return this.prisma.order.create({
      data: { channel, originalText: text, customerId: interpreted.customerId, questions, items: { create: items } },
      include: withDetails,
    });
  }

  listDrafts() {
    return this.prisma.order.findMany({
      where: { status: OrderStatus.DRAFT },
      orderBy: { id: 'desc' },
      include: withDetails,
    });
  }

  // BR-31: read only. No transaction, no stock, no invoice number, no issuer.
  async previewDanfe(orderId: number): Promise<Buffer> {
    const order = await this.prisma.order.findUnique({ where: { id: orderId }, include: withDetails });
    if (!order) throw new NotFoundException(`Order ${orderId} not found`);
    if (order.status !== OrderStatus.DRAFT) {
      throw new ConflictException('Only drafts have a preview: use the invoice DANFE');
    }
    if (!order.customer) throw new UnprocessableEntityException('Order has no customer: pick one before previewing'); // BR-34
    if (order.items.length === 0) throw new UnprocessableEntityException('Order has no items');

    // BR-33: same builder and tax rules as approval. Number 0 until approval assigns the real one.
    const xml = await buildNfeXml(toNfeData(0, order.customer, order.items), new Date(), PREVIEW_NOTE);
    return generateDanfe(previewProc(xml));
  }

  // Approve = take the stock + issue the NF-e + create the invoice, all or nothing (BR-11, BR-24)
  async approve(orderId: number) {
    try {
      return await this.prisma.$transaction(
        async (tx) => {
          const order = await tx.order.findUnique({ where: { id: orderId }, include: withDetails });
          if (!order) throw new NotFoundException(`Order ${orderId} not found`);

          // BR-14: ready to approve
          const customer = order.customer;
          if (!customer) throw new UnprocessableEntityException('Order has no customer: pick one before approving');
          if (order.items.length === 0) throw new UnprocessableEntityException('Order has no items');

          // BR-13: only changes if it is still a DRAFT
          const changed = await tx.order.updateMany({
            where: { id: orderId, status: OrderStatus.DRAFT },
            data: { status: OrderStatus.APPROVED },
          });
          if (changed.count === 0) throw new ConflictException('Order was already approved or rejected');

          for (const item of order.items) {
            if (item.lotId === null) throw new UnprocessableEntityException(`Item ${item.product.code} has no lot`); // BR-14
            // BR-12: UPDATE ... WHERE balance >= quantity. The database guarantees it never goes negative.
            const taken = await tx.lot.updateMany({
              where: { id: item.lotId, balance: { gte: item.quantity } },
              data: { balance: { decrement: item.quantity } },
            });
            if (taken.count === 0) throw new ConflictException(`Lot ${item.lot?.code} has no balance for ${item.quantity}`);
          }

          // BR-15: next number in the series
          const series = 1;
          const last = await tx.invoice.aggregate({ where: { series }, _max: { number: true } });
          const number = (last._max.number ?? 0) + 1;

          // BR-24: build → sign → validate → issue. Any failure rolls back the whole approval.
          const signed = await signNfe(await buildNfeXml(toNfeData(number, customer, order.items)));

          const xsd = await validateNfe(signed);
          if (!xsd.valid) {
            throw new UnprocessableEntityException({ message: 'NF-e XML failed the official XSD', errors: xsd.errors });
          }

          const issued = await this.issuer.issue(signed);
          const accessKey = accessKeyOf(signed);
          if (!issued.authorized || !issued.protocol || !accessKey) throw new UnprocessableEntityException(issued.reason);

          // BR-25: the invoice keeps the nfeProc (NF-e + protocol), not the bare NF-e
          return tx.invoice.create({
            data: { series, number, accessKey, xml: issued.xmlProc, protocol: issued.protocol, orderId },
          });
        },
        { timeout: 15000 },
      );
    } catch (error) {
      // BR-15: two approvals picked the same number; the unique constraint caught it
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('Invoice number taken by a concurrent approval, try again');
      }
      throw error;
    }
  }

  // BR-8: price from the message, else last approved price for this customer, else list price (with a question)
  private async resolvePrice(customerId: number | null, product: Product, stated: number | null, questions: string[]) {
    if (stated !== null) return stated;

    if (customerId !== null) {
      const last = await this.prisma.orderItem.findFirst({
        where: { productId: product.id, order: { customerId, status: OrderStatus.APPROVED } },
        orderBy: { order: { id: 'desc' } },
      });
      if (last) return last.unitPrice;
    }

    questions.push(`Sem histórico de preço para ${product.code}: usado o preço de tabela.`);
    return product.basePrice;
  }
}

// Order from the database → the data the NF-e builder needs
function toNfeData(
  number: number,
  customer: NonNullable<OrderWithDetails['customer']>,
  items: OrderWithDetails['items'],
): NfeData {
  return {
    number,
    customer: {
      cnpj: customer.cnpj, name: customer.name, ie: null,
      state: customer.state, city: customer.city, cityCode: customer.cityCode,
    },
    items: items.map((i) => ({
      code: i.product.code, name: i.product.name, ncm: i.product.ncm, unit: i.product.unit,
      quantity: i.quantity, unitPrice: Number(i.unitPrice), lot: i.lot?.code ?? null,
    })),
  };
}