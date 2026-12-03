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

// We test the business rule, not the AI: the fake model returns whatever we put in `reply`.
// It reads `reply` at call time, so each test can change it.
let reply: object = {};
const fakeModel = new MockLanguageModelV4({
  doGenerate: async () => ({
    content: [{ type: 'text', text: JSON.stringify(reply) }],
    finishReason: { unified: 'stop', raw: 'stop' },
    usage: {
      inputTokens: { total: 10, noCache: 10, cacheRead: 0, cacheWrite: 0 },
      outputTokens: { total: 10, text: 10, reasoning: 0 },
    },
    warnings: [],
  }),
});

let app: INestApplication;
let prisma: PrismaService;
let customerId: number;
let lotId: number;

const api = () => request(app.getHttpServer());
const balance = async () => (await prisma.lot.findUniqueOrThrow({ where: { id: lotId } })).balance;

async function createDraft(quantity: number, withCustomer = true): Promise<number> {
  reply = {
    customerId: withCustomer ? customerId : null,
    items: [{ productCode: 'TEST-FD30', quantity, unitPrice: 150 }],
    questions: [],
  };
  const res = await api().post('/orders').send({ text: `manda ${quantity} fardos` }).expect(201);
  return res.body.id;
}

beforeAll(async () => {
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(LLM)
    .useValue(fakeModel)
    .compile();
  app = moduleRef.createNestApplication();
  app.useGlobalPipes(new StandardSchemaValidationPipe()); // same as main.ts
  await app.init();
  prisma = app.get(PrismaService);
});

afterAll(async () => {
  await app.close();
});

// Every test starts from a clean database: 1 customer, 1 product, 1 lot with 100
beforeEach(async () => {
  await prisma.$executeRaw`TRUNCATE "OrderItem", "Invoice", "Order", "Lot", "Product", "Customer" RESTART IDENTITY CASCADE`;
  const customer = await prisma.customer.create({
    data: { name: 'TEST CUSTOMER LTDA', cnpj: '11222333000181', city: 'Pelotas', state: 'RS', cityCode: '4314407', segment: 'RETAIL' },
  });
  const product = await prisma.product.create({
    data: { code: 'TEST-FD30', name: 'ARROZ TESTE FARDO 6X5KG', unit: 'FD', ncm: '10063021', weightKg: 30, basePrice: 158 },
  });
  const lot = await prisma.lot.create({
    data: { code: 'LTEST-01', productId: product.id, balance: 100, expiresAt: new Date('2027-06-01') },
  });
  customerId = customer.id;
  lotId = lot.id;
});

describe('POST /orders/:id/approve', () => {
  it('approves, takes the stock and creates invoice 1 (BR-11)', async () => {
    const id = await createDraft(40);

    await api().post(`/orders/${id}/approve`).expect(201);

    expect(await balance()).toBe(60);
    expect((await prisma.order.findUniqueOrThrow({ where: { id } })).status).toBe('APPROVED');
    const invoice = await prisma.invoice.findFirstOrThrow({ where: { orderId: id } });
    expect(invoice).toMatchObject({ series: 1, number: 1 });
    expect(invoice.xml).toContain('<nfeProc'); // BR-25
    expect(invoice.xml).toContain('<cStat>100</cStat>');  
  });

  it('never approves the same order twice (BR-13)', async () => {
    const id = await createDraft(40);
    await api().post(`/orders/${id}/approve`).expect(201);

    await api().post(`/orders/${id}/approve`).expect(409);

    expect(await balance()).toBe(60);
  });

  it('two approvals at the same time never make the balance negative (BR-12)', async () => {
    const a = await createDraft(70);
    const b = await createDraft(70); // 70 + 70 > 100

    const [ra, rb] = await Promise.all([
      api().post(`/orders/${a}/approve`),
      api().post(`/orders/${b}/approve`),
    ]);

    expect([ra.status, rb.status].sort((x, y) => x - y)).toEqual([201, 409]);
    expect(await balance()).toBe(30);
    expect(await prisma.invoice.count()).toBe(1); // the one that failed left nothing half-done
  });

  it('does not approve an order without a customer (BR-14)', async () => {
    const id = await createDraft(40, false);

    await api().post(`/orders/${id}/approve`).expect(422);

    expect((await prisma.order.findUniqueOrThrow({ where: { id } })).status).toBe('DRAFT');
    expect(await balance()).toBe(100);
  });

  it('downloads the XML as <access key>-procNFe.xml (BR-38, BR-39)', async () => {
    const id = await createDraft(40);
    const invoice = (await api().post(`/orders/${id}/approve`).expect(201)).body;

    const res = await api()
      .get(`/invoices/${invoice.id}/xml`)
      .buffer(true)
      .parse((r, done) => { // read the body as text whatever the content type
        let data = '';
        r.on('data', (chunk: Buffer) => (data += chunk.toString()));
        r.on('end', () => done(null, data));
      })
      .expect(200);

    expect(res.headers['content-disposition']).toContain('attachment');
    expect(res.headers['content-disposition']).toContain(`${invoice.accessKey}-procNFe.xml`);
    expect(res.body).toContain('<nfeProc');
    expect(res.body).toContain('<cStat>100</cStat>');
  });
});

describe('GET /orders/:id/preview-danfe', () => {
  it('returns a PDF and changes nothing (BR-31)', async () => {
    const id = await createDraft(40);

    const res = await api().get(`/orders/${id}/preview-danfe`).expect(200);

    expect(res.headers['content-type']).toContain('application/pdf');
    expect((res.body as Buffer).subarray(0, 4).toString()).toBe('%PDF'); // binary body: Supertest returns a Buffer for PDFs
    expect(await balance()).toBe(100);
    expect(await prisma.invoice.count()).toBe(0);
    expect((await prisma.order.findUniqueOrThrow({ where: { id } })).status).toBe('DRAFT');
  });

  it('needs a customer (BR-34)', async () => {
    const id = await createDraft(40, false);

    await api().get(`/orders/${id}/preview-danfe`).expect(422);
  });
});