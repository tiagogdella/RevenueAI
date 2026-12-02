import { Body, Controller, Get, HttpCode, Post, Param, ParseIntPipe, StreamableFile } from '@nestjs/common';
import { z } from 'zod';
import { Channel } from '../generated/prisma/client.js';
import { OrderInterpreterService } from './order-interpreter.service.js';
import { InterpretBody } from './order.schema.js';
import { OrdersService } from './orders.service.js';

// Same text rules as /interpret, plus the channel
const CreateOrderBody = InterpretBody.extend({
  channel: z.enum(Channel).default(Channel.TEXT),
});
type CreateOrderBody = z.infer<typeof CreateOrderBody>;

@Controller('orders')
export class OrdersController {
  constructor(
    private readonly orders: OrdersService,
    private readonly interpreter: OrderInterpreterService,
  ) {}

  @Post()
  create(@Body({ schema: CreateOrderBody }) body: CreateOrderBody) {
    return this.orders.createDraft(body.text, body.channel);
  }

  @Get('drafts')
  drafts() {
    return this.orders.listDrafts();
  }

  @Get(':id/preview-danfe')
  async previewDanfe(@Param('id', ParseIntPipe) id: number) {
    const pdf = await this.orders.previewDanfe(id);
    return new StreamableFile(pdf, { type: 'application/pdf', disposition: `inline; filename="previa-pedido-${id}.pdf"` });
  }

  @Post(':id/approve')
  approve(@Param('id', ParseIntPipe) id: number) {
    return this.orders.approve(id);
  }

  @Post('interpret')
  @HttpCode(200) // nothing is created (BR-5), so 200 instead of POST's default 201
  interpret(@Body({ schema: InterpretBody }) body: InterpretBody) {
    return this.interpreter.interpret(body.text);
  }
}