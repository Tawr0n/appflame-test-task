import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Res,
} from '@nestjs/common';
import { ApiCreatedResponse, ApiOkResponse } from '@nestjs/swagger';
import type { FastifyReply } from 'fastify';
import type { AuthUser } from '../auth/auth-user.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { Role } from '../auth/role.js';
import { Roles } from '../auth/roles.decorator.js';
import {
  type Order,
  orderIdSchema,
  orderSchema,
  type PlaceOrderBody,
  placeOrderBodySchema,
} from './orders.schemas.js';
import { OrdersService } from './orders.service.js';

const ORDERS_PATH = '/api/v1/orders';

@Controller('orders')
export class OrdersController {
  constructor(private readonly orders: OrdersService) {}

  @Post()
  @Roles(Role.Customer)
  @HttpCode(HttpStatus.CREATED)
  @ApiCreatedResponse({
    description: 'The placed Order, Pending, priced from the Catalog.',
    headers: {
      Location: {
        description: 'The URL of the new Order.',
        schema: { type: 'string', example: '/api/v1/orders/{id}' },
      },
    },
    standardSchema: orderSchema,
  })
  async place(
    @CurrentUser() customer: AuthUser,
    @Body({ schema: placeOrderBodySchema }) body: PlaceOrderBody,
    @Res({ passthrough: true }) reply: FastifyReply,
  ): Promise<Order> {
    const order = await this.orders.place(customer, body);
    void reply.header('location', `${ORDERS_PATH}/${order.id}`);
    return order;
  }

  @Get(':id')
  @ApiOkResponse({
    description: 'The Order. A Customer reads only their own; Staff reads any.',
    standardSchema: orderSchema,
  })
  async get(
    @CurrentUser() caller: AuthUser,
    @Param('id', { schema: orderIdSchema }) id: string,
  ): Promise<Order> {
    return this.orders.get(caller, id);
  }
}
