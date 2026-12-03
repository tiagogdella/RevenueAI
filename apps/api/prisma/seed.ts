import 'dotenv/config';
import { faker } from '@faker-js/faker/locale/pt_BR';
import { PrismaPg } from '@prisma/adapter-pg';
import { Channel, OrderStatus, PrismaClient, Segment } from '../src/generated/prisma/client.js';

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});

faker.seed(42); // same seed = same data on every run (the eval depends on it)

// Fake CNPJ with valid check digits: the XSD doesn't check them, SEFAZ does
function fakeCnpj(): string {
  const base = faker.string.numeric(8) + '0001'; // 0001 = head office
  const checkDigit = (digits: string, weights: number[]) => {
    const sum = weights.reduce((acc, w, i) => acc + w * Number(digits[i]), 0);
    const rest = sum % 11;
    return rest < 2 ? 0 : 11 - rest;
  };
  const d1 = checkDigit(base, [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
  const d2 = checkDigit(base + d1, [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
  return `${base}${d1}${d2}`;
}

// Products of a rice mill (synthetic data, real NCM codes from the TIPI table)
const products = [
  { code: 'ARZ-T1-1KG', name: 'ARROZ BRANCO TIPO 1 PACOTE 1KG', unit: 'PCT', weightKg: 1, ncm: '10063021', basePrice: 5.9 },
  { code: 'ARZ-T1-5KG', name: 'ARROZ BRANCO TIPO 1 PACOTE 5KG', unit: 'PCT', weightKg: 5, ncm: '10063021', basePrice: 27.5 },
  { code: 'ARZ-T1-FD10', name: 'ARROZ BRANCO TIPO 1 FARDO 10X1KG', unit: 'FD', weightKg: 10, ncm: '10063021', basePrice: 56 },
  { code: 'ARZ-T1-FD30', name: 'ARROZ BRANCO TIPO 1 FARDO 6X5KG', unit: 'FD', weightKg: 30, ncm: '10063021', basePrice: 158 },
  { code: 'ARZ-PB-FD30', name: 'ARROZ PARBOILIZADO TIPO 1 FARDO 6X5KG', unit: 'FD', weightKg: 30, ncm: '10063011', basePrice: 165 },
  { code: 'ARZ-T2-SC25', name: 'ARROZ BRANCO TIPO 2 SACO 25KG', unit: 'SC', weightKg: 25, ncm: '10063021', basePrice: 110 },
  { code: 'ARZ-T1-SC50', name: 'ARROZ BRANCO TIPO 1 SACO 50KG', unit: 'SC', weightKg: 50, ncm: '10063021', basePrice: 235 },
  { code: 'ARZ-T1-SC60', name: 'ARROZ BRANCO TIPO 1 SACO 60KG', unit: 'SC', weightKg: 60, ncm: '10063021', basePrice: 280 },
  { code: 'ARZ-GRANEL', name: 'ARROZ BRANCO TIPO 1 A GRANEL', unit: 'KG', weightKg: 1, ncm: '10063021', basePrice: 4.4 },
  { code: 'QUIRERA-SC50', name: 'ARROZ QUEBRADO (QUIRERA) SACO 50KG', unit: 'SC', weightKg: 50, ncm: '10064000', basePrice: 95 },
  { code: 'FARELO-SC40', name: 'FARELO DE ARROZ SACO 40KG', unit: 'SC', weightKg: 40, ncm: '23024000', basePrice: 48 },
  { code: 'FARELO-GRANEL', name: 'FARELO DE ARROZ A GRANEL', unit: 'KG', weightKg: 1, ncm: '23024000', basePrice: 1.1 },
];

// Customers: two "Zé" on purpose, so the AI has to disambiguate
const customers = [
  { name: 'MERCADO DO ZE LTDA', nickname: 'mercado do Zé', city: 'Pelotas', state: 'RS', cityCode: '4314407', segment: Segment.RETAIL },
  { name: 'ZE CARLOS COMERCIO DE ALIMENTOS LTDA', nickname: 'Zé Carlos', city: 'Porto Alegre', state: 'RS', cityCode: '4314902', segment: Segment.WHOLESALE },
  { name: 'SUPERMERCADO BOA COMPRA LTDA', nickname: 'Boa Compra', city: 'Caxias do Sul', state: 'RS', cityCode: '4305108', segment: Segment.RETAIL },
  { name: 'ATACADAO SUL DISTRIBUIDORA LTDA', nickname: 'Atacadão Sul', city: 'Canoas', state: 'RS', cityCode: '4304606', segment: Segment.WHOLESALE },
  { name: 'RACOES SANTA MARIA LTDA', nickname: 'Rações SM', city: 'Santa Maria', state: 'RS', cityCode: '4316907', segment: Segment.INDUSTRY },
  { name: 'DISTRIBUIDORA LITORAL CATARINENSE LTDA', nickname: 'Litoral', city: 'Florianópolis', state: 'SC', cityCode: '4205407', segment: Segment.WHOLESALE },
  { name: 'EMPORIO CURITIBANO LTDA', nickname: 'Empório', city: 'Curitiba', state: 'PR', cityCode: '4106902', segment: Segment.RETAIL },
  { name: 'CERVEJARIA PAULISTA LTDA', nickname: 'Cervejaria', city: 'São Paulo', state: 'SP', cityCode: '3550308', segment: Segment.INDUSTRY },
];

// BR-35: orders invoiced in the ERP before RevenueAI existed. They are APPROVED and have no Invoice row.
// BR-37: a fixed list (no faker), created after the lots, so the random data above never changes.
// Items are [product code, quantity, negotiated price].
const history: { customer: string; channel: Channel; date: string; text: string; items: [string, number, number][] }[] = [
  { customer: 'MERCADO DO ZE LTDA', channel: Channel.WHATSAPP, date: '2026-10-06', text: 'bom dia, manda 40 fardos de 30 e 20 fardos de 10', items: [['ARZ-T1-FD30', 40, 152], ['ARZ-T1-FD10', 20, 54]] },
  { customer: 'MERCADO DO ZE LTDA', channel: Channel.WHATSAPP, date: '2026-11-10', text: 'manda mais 30 fardos de 30, mesmo preço', items: [['ARZ-T1-FD30', 30, 152]] },
  { customer: 'ZE CARLOS COMERCIO DE ALIMENTOS LTDA', channel: Channel.WHATSAPP, date: '2026-10-14', text: 'Zé Carlos aqui, preciso de 50 sacos de 50 a 228', items: [['ARZ-T1-SC50', 50, 228]] },
  { customer: 'SUPERMERCADO BOA COMPRA LTDA', channel: Channel.EMAIL, date: '2026-10-20', text: 'Pedido: 100 pacotes de 5kg e 200 pacotes de 1kg', items: [['ARZ-T1-5KG', 100, 26.8], ['ARZ-T1-1KG', 200, 5.75]] },
  { customer: 'ATACADAO SUL DISTRIBUIDORA LTDA', channel: Channel.SPREADSHEET, date: '2026-10-22', text: 'Atacadão Sul: 80 fardos parboilizado 6x5', items: [['ARZ-PB-FD30', 80, 160]] },
  { customer: 'ATACADAO SUL DISTRIBUIDORA LTDA', channel: Channel.SPREADSHEET, date: '2026-11-19', text: 'Atacadão Sul: 60 sacos de 60', items: [['ARZ-T1-SC60', 60, 272]] },
  { customer: 'RACOES SANTA MARIA LTDA', channel: Channel.WHATSAPP, date: '2026-10-09', text: 'manda 5 toneladas de farelo a granel', items: [['FARELO-GRANEL', 5000, 1.05]] },
  { customer: 'RACOES SANTA MARIA LTDA', channel: Channel.WHATSAPP, date: '2026-11-05', text: '120 sacos de farelo e 40 de quirera', items: [['FARELO-SC40', 120, 46.5], ['QUIRERA-SC50', 40, 92]] },
  { customer: 'DISTRIBUIDORA LITORAL CATARINENSE LTDA', channel: Channel.EMAIL, date: '2026-10-28', text: 'Segue pedido: 70 fardos de 30 e 30 sacos de 25 tipo 2', items: [['ARZ-T1-FD30', 70, 155], ['ARZ-T2-SC25', 30, 107]] },
  { customer: 'EMPORIO CURITIBANO LTDA', channel: Channel.EMAIL, date: '2026-11-03', text: '25 fardos de parboilizado e 50 pacotes de 1kg', items: [['ARZ-PB-FD30', 25, 163], ['ARZ-T1-1KG', 50, 5.9]] },
  { customer: 'CERVEJARIA PAULISTA LTDA', channel: Channel.EMAIL, date: '2026-10-15', text: 'Precisamos de 8 toneladas de arroz a granel para a produção', items: [['ARZ-GRANEL', 8000, 4.25]] },
  { customer: 'CERVEJARIA PAULISTA LTDA', channel: Channel.EMAIL, date: '2026-11-24', text: '200 sacos de quirera, por favor', items: [['QUIRERA-SC50', 200, 91]] },
];

async function main() {
  // Wipe everything and restart ids at 1, so every run produces the same ids
  await prisma.$executeRaw`TRUNCATE "OrderItem", "Invoice", "Order", "Lot", "Product", "Customer" RESTART IDENTITY CASCADE`;

  for (const c of customers) {
    await prisma.customer.create({ data: { ...c, cnpj: fakeCnpj() } });
  }

  let lotSeq = 0;
  for (const p of products) {
    const product = await prisma.product.create({ data: p });

    for (let i = 1; i <= 3; i++) {
      lotSeq++;
      const isBulk = p.unit === 'KG'; // bulk is counted in kg, so much bigger numbers
      const balance =
        i === 3 ? 0 // third lot is always empty: the system must never pick it
        : isBulk ? faker.number.int({ min: 5000, max: 30000 })
        : faker.number.int({ min: 20, max: 500 });

      await prisma.lot.create({
        data: {
          code: `L2611-${String(lotSeq).padStart(2, '0')}`,
          productId: product.id,
          balance,
          // fixed dates: "now + 6 months" would change every day and break repeatability
          expiresAt: faker.date.between({ from: '2027-03-01', to: '2027-12-31' }),
        },
      });
    }
  }

    // BR-36: history never takes stock; the balances above are already the current stock
  for (const h of history) {
    const customer = await prisma.customer.findFirstOrThrow({ where: { name: h.customer } });
    const items = [];
    for (const [code, quantity, unitPrice] of h.items) {
      const product = await prisma.product.findUniqueOrThrow({
        where: { code },
        include: { lots: { orderBy: { id: 'asc' }, take: 1 } },
      });
      items.push({ productId: product.id, lotId: product.lots[0].id, quantity, unitPrice });
    }
    await prisma.order.create({
      data: {
        channel: h.channel,
        status: OrderStatus.APPROVED,
        originalText: h.text,
        customerId: customer.id,
        createdAt: new Date(h.date),
        items: { create: items },
      },
    });
  }

  console.log(`seed: ${customers.length} customers, ${products.length} products, ${lotSeq} lots, ${history.length} orders`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());