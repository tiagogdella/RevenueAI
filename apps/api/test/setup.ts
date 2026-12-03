import { type INestApplication, StandardSchemaValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { MockLanguageModelV4 } from 'ai/test';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { LLM } from '../src/orders/model.js';
import { PrismaService } from '../src/prisma/prisma.service.js';

// Safety net: these tests wipe the database
if (!process.env.DATABASE_URL?.endsWith('/billing_test')) {
  throw new Error('e2e tests must run against billing_test');
}

// Fake model controls: each test sets what it answers, or makes it fail, and can count the calls
export const llm = { reply: {} as object, fail: false, calls: 0 };

const fakeModel = new MockLanguageModelV4({
  doGenerate: async () => {
    llm.calls++;
    if (llm.fail) throw new Error('model is down');
    return {
      content: [{ type: 'text', text: JSON.stringify(llm.reply) }],
      finishReason: { unified: 'stop', raw: 'stop' },
      usage: {
        inputTokens: { total: 10, noCache: 10, cacheRead: 0, cacheWrite: 0 },
        outputTokens: { total: 10, text: 10, reasoning: 0 },
      },
      warnings: [],
    };
  },
});

export async function startApp() {
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(LLM)
    .useValue(fakeModel)
    .compile();
  const app: INestApplication = moduleRef.createNestApplication();
  app.useGlobalPipes(new StandardSchemaValidationPipe()); // same as main.ts
  await app.init();
  return { app, prisma: app.get(PrismaService), api: () => request(app.getHttpServer()) };
}

// Clean database with 1 customer and 1 product (base price 158), no lots. Fake model back to normal.
export async function resetDb(prisma: PrismaService) {
  llm.reply = {};
  llm.fail = false;
  llm.calls = 0;
  await prisma.$executeRaw`TRUNCATE "OrderItem", "Invoice", "Order", "Lot", "Product", "Customer" RESTART IDENTITY CASCADE`;
  const customer = await prisma.customer.create({
    data: { name: 'TEST CUSTOMER LTDA', cnpj: '11222333000181', city: 'Pelotas', state: 'RS', cityCode: '4314407', segment: 'RETAIL' },
  });
  const product = await prisma.product.create({
    data: { code: 'TEST-FD30', name: 'ARROZ TESTE FARDO 6X5KG', unit: 'FD', ncm: '10063021', weightKg: 30, basePrice: 158 },
  });
  return { customerId: customer.id, productId: product.id };
}