import { Controller, Get, NotFoundException, Param, ParseIntPipe, StreamableFile } from '@nestjs/common';
import { generateDanfe } from '../nfe/danfe.js';
import { PrismaService } from '../prisma/prisma.service.js';

@Controller('invoices')
export class InvoicesController {
  constructor(private readonly prisma: PrismaService) {}

  // BR-38/39: the stored nfeProc, as a download named the way accounting systems expect
  @Get(':id/xml')
  async xml(@Param('id', ParseIntPipe) id: number) {
    const invoice = await this.find(id);
    return new StreamableFile(Buffer.from(invoice.xml), {
      type: 'application/xml',
      disposition: `attachment; filename="${invoice.accessKey}-procNFe.xml"`,
    });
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