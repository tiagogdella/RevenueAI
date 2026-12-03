import type { INestApplication } from '@nestjs/common';
import type { PrismaService } from '../src/prisma/prisma.service.js';
import { llm, resetDb, startApp } from './setup.js';

let app: INestApplication;
let prisma: PrismaService;
let api: Awaited<ReturnType<typeof startApp>>['api'];

beforeAll(async () => {
  ({ app, prisma, api } = await startApp());
});
afterAll(async () => {
  await app.close();
});
beforeEach(async () => {
  await resetDb(prisma);
});

describe('POST /orders/interpret', () => {
  it('rejects a text that is too short without calling the model', async () => {
    await api().post('/orders/interpret').send({ text: 'x' }).expect(400);

    expect(llm.calls).toBe(0);
  });

  it('turns a customer or product the model made up into null plus a question (BR-1)', async () => {
    llm.reply = { customerId: 999, items: [{ productCode: 'NOPE', quantity: 10, unitPrice: null }], questions: [] };

    const res = await api().post('/orders/interpret').send({ text: 'manda 10 fardos' }).expect(200);

    expect(res.body.customerId).toBeNull();
    expect(res.body.items[0].productCode).toBeNull();
    expect(res.body.questions).toHaveLength(2);
  });

  it('answers 502, not 500, when the model fails', async () => {
    llm.fail = true;

    await api().post('/orders/interpret').send({ text: 'manda 10 fardos' }).expect(502);
  });
});