import { Controller, Get, Header, NotFoundException, Param, ParseIntPipe, StreamableFile } from '@nestjs/common';
import { generateDanfe } from '../nfe/danfe.js';
import { PrismaService } from '../prisma/prisma.service.js';

@Controller('invoices')
export class InvoicesController {
  constructor(private readonly prisma: PrismaService) {}

  @Get(':id/xml')
  @Header('Content-Type', 'application/xml')
  async xml(@Param('id', ParseIntPipe) id: number) {
    return (await this.find(id)).xml;
  }

  @Get(':id/danfe')
  async danfe(@Param('id', ParseIntPipe) id: number) {
    const invoice = await this.find(id);
    const pdf = await generateDanfe(invoice.xml);
    // inline: the browser opens it instead of downloading
    return new StreamableFile(pdf, { type: 'application/pdf', disposition: `inline; filename="danfe-${invoice.number}.pdf"` });
  }

  private async find(id: number) {
    const invoice = await this.prisma.invoice.findUnique({ where: { id } });
    if (!invoice) throw new NotFoundException(`Invoice ${id} not found`);
    return invoice;
  }
}