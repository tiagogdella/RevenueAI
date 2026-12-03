import type { INestApplication } from '@nestjs/common';
import type { PrismaService } from '../src/prisma/prisma.service.js';
import { llm, resetDb, startApp } from './setup.js';

let app: INestApplication;
let prisma: PrismaService;
let api: Awaited<ReturnType<typeof startApp>>['api'];
let customerId: number;
let productId: number;

const addLot = (code: string, balance: number, expiresAt: string) =>
  prisma.lot.create({ data: { code, productId, balance, expiresAt: new Date(expiresAt) } });

// Creates a draft for 40 bales; the model answers with `unitPrice` (null = message had no price)
async function createDraft(unitPrice: number | null = 150) {
  llm.reply = { customerId, items: [{ productCode: 'TEST-FD30', quantity: 40, unitPrice }], questions: [] };
  const res = await api().post('/orders').send({ text: 'manda 40 fardos' }).expect(201);
  return res.body;
}

beforeAll(async () => {
  ({ app, prisma, api } = await startApp());
});
afterAll(async () => {
  await app.close();
});
beforeEach(async () => {
  ({ customerId, productId } = await resetDb(prisma));
});

describe('POST /orders (draft)', () => {
  it('uses the lot that expires first (BR-6)', async () => {
    await addLot('L-MAR', 100, '2027-03-01');
    const jan = await addLot('L-JAN', 100, '2027-01-01');

    const draft = await createDraft();

    expect(draft.items[0].lotId).toBe(jan.id);
  });

  it('skips a lot with balance 0, even if it expires first (BR-6)', async () => {
    await addLot('L-JAN', 0, '2027-01-01');
    const mar = await addLot('L-MAR', 100, '2027-03-01');

    const draft = await createDraft();

    expect(draft.items[0].lotId).toBe(mar.id);
  });

  it('leaves the lot empty and asks when no lot has enough (BR-7)', async () => {
    await addLot('L-SMALL', 30, '2027-01-01');

    const draft = await createDraft();

    expect(draft.items[0].lotId).toBeNull();
    expect(draft.questions.join(' ')).toContain('Nenhum lote');
  });

  it('uses the last approved price when the message has none (BR-8)', async () => {
    await addLot('L-JAN', 100, '2027-01-01');
    await prisma.order.create({
      data: {
        channel: 'TEXT', originalText: 'pedido antigo', customerId, status: 'APPROVED',
        items: { create: [{ productId, quantity: 10, unitPrice: 150 }] },
      },
    });

    const draft = await createDraft(null);

    expect(Number(draft.items[0].unitPrice)).toBe(150);
  });

  it('uses the base price and asks when there is no price and no history (BR-8)', async () => {
    await addLot('L-JAN', 100, '2027-01-01');

    const draft = await createDraft(null);

    expect(Number(draft.items[0].unitPrice)).toBe(158);
    expect(draft.questions.join(' ')).toContain('Sem histórico');
  });

  it('never touches lot balances (BR-9)', async () => {
    await addLot('L-JAN', 100, '2027-01-01');
    await addLot('L-MAR', 100, '2027-03-01');

    await createDraft();

    const balances = (await prisma.lot.findMany({ orderBy: { id: 'asc' } })).map((l) => l.balance);
    expect(balances).toEqual([100, 100]);
  });

  it('answers 502 and saves nothing when the model fails', async () => {
    llm.fail = true;

    await api().post('/orders').send({ text: 'manda 40 fardos' }).expect(502);

    expect(await prisma.order.count()).toBe(0);
  });
});

describe('GET /orders/drafts', () => {
  it('returns only drafts', async () => {
    await addLot('L-JAN', 100, '2027-01-01');
    const kept = await createDraft();
    const approved = await createDraft();
    await prisma.order.update({ where: { id: approved.id }, data: { status: 'APPROVED' } });

    const res = await api().get('/orders/drafts').expect(200);

    expect(res.body.map((o: { id: number }) => o.id)).toEqual([kept.id]);
  });
});