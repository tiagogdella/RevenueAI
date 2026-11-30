import { Module } from '@nestjs/common';
import { createModel, LLM } from './model.js';
import { OrderInterpreterService } from './order-interpreter.service.js';
import { OrdersController } from './orders.controller.js';
import { OrdersService } from './orders.service.js';
import { NFE_GENERATOR } from '../invoices/nfe-generator.js';
import { PendingNfeGenerator } from '../invoices/pending-nfe-generator.js';

@Module({
  controllers: [OrdersController],
  providers: [
    OrdersService,
    OrderInterpreterService,
    { provide: LLM, useFactory: createModel },
    { provide: NFE_GENERATOR, useClass: PendingNfeGenerator },
  ],
})
export class OrdersModule {}