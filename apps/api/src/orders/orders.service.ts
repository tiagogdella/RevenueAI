import { ConflictException, Inject, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { Channel, OrderStatus, Prisma, type Product } from '../generated/prisma/client.js';
import { NFE_GENERATOR, type NfeGenerator } from '../invoices/nfe-generator.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { OrderInterpreterService } from './order-interpreter.service.js';

// What every order response includes
const withDetails = { customer: true, items: { include: { product: true, lot: true } } } as const;

@Injectable()
export class OrdersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly interpreter: OrderInterpreterService,
    @Inject(NFE_GENERATOR) private readonly nfe: NfeGenerator,  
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

  // Approve = take the stock + create the invoice, all or nothing (BR-11)
  async approve(orderId: number) {
    try {
      return await this.prisma.$transaction(
        async (tx) => {
          const order = await tx.order.findUnique({ where: { id: orderId }, include: withDetails });
          if (!order) throw new NotFoundException(`Order ${orderId} not found`);

          // BR-14: ready to approve
          if (order.customerId === null) throw new UnprocessableEntityException('Order has no customer: pick one before approving');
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

          const nfe = await this.nfe.generate({ series, number, order });
          return tx.invoice.create({ data: { series, number, accessKey: nfe.accessKey, xml: nfe.xml, orderId } });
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