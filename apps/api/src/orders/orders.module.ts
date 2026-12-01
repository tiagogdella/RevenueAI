import { Module } from '@nestjs/common';
import { ISSUER, SimulatedIssuer } from '../nfe/issuer.js';
import { createModel, LLM } from './model.js';
import { OrderInterpreterService } from './order-interpreter.service.js';
import { OrdersController } from './orders.controller.js';
import { OrdersService } from './orders.service.js';

@Module({
  controllers: [OrdersController],
  providers: [
    OrdersService,
    OrderInterpreterService,
    { provide: LLM, useFactory: createModel },
    { provide: ISSUER, useClass: SimulatedIssuer }, // BR-23: swap this line for a real issuer
  ],
})
export class OrdersModule {}