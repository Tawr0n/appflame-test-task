import {
  applyDecorators,
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  Res,
} from '@nestjs/common';
import { ApiCreatedResponse, ApiOkResponse } from '@nestjs/swagger';
import type { FastifyReply } from 'fastify';
import type { AuthUser } from '../auth/auth-user.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { Role } from '../auth/role.js';
import { Roles } from '../auth/roles.decorator.js';
import {
  type ListOrdersQuery,
  listOrdersQuerySchema,
  type Order,
  orderIdSchema,
  type OrderPage,
  orderPageSchema,
  orderSchema,
  type PlaceOrderBody,
  placeOrderBodySchema,
} from './orders.schemas.js';
import { ApiProblemResponse } from '../openapi/problem-responses.js';
import { OrdersService } from './orders.service.js';
import { OrderAction } from './domain/transitions.js';

const ORDERS_PATH = '/api/v1/orders';

/**
 * The documented responses of a transition endpoint: the `400` and `404`
 * they all share, and each one's own `200`, `403` and `409` (ADR 0006).
 */
function ApiTransition(docs: {
  ok: string;
  forbidden: string;
  conflict: string;
}): MethodDecorator {
  return applyDecorators(
    HttpCode(HttpStatus.OK),
    ApiProblemResponse(
      HttpStatus.BAD_REQUEST,
      'The id is not a UUID.',
      'ParameterValidationProblem',
    ),
    ApiProblemResponse(HttpStatus.FORBIDDEN, docs.forbidden, 'ProblemDetails'),
    ApiProblemResponse(
      HttpStatus.NOT_FOUND,
      "No such Order, or, for a Customer, another Customer's Order.",
      'ProblemDetails',
    ),
    ApiProblemResponse(
      HttpStatus.CONFLICT,
      `${docs.conflict} Also sent when another transition changed the status first.`,
      'ProblemDetails',
    ),
    ApiOkResponse({ description: docs.ok, standardSchema: orderSchema }),
  );
}

@Controller('orders')
export class OrdersController {
  constructor(private readonly orders: OrdersService) {}

  @Post()
  @Roles(Role.Customer)
  @ApiProblemResponse(
    HttpStatus.BAD_REQUEST,
    'The body is not valid JSON.',
    'ProblemDetails',
  )
  @ApiProblemResponse(
    HttpStatus.FORBIDDEN,
    'Only a Customer places Orders.',
    'ProblemDetails',
  )
  @ApiProblemResponse(
    HttpStatus.UNSUPPORTED_MEDIA_TYPE,
    'The body is not `application/json`.',
    'ProblemDetails',
  )
  @ApiProblemResponse(
    HttpStatus.UNPROCESSABLE_ENTITY,
    'The body breaks its schema (`errors` with JSON Pointers), or names Products not in the Catalog (`unknownProductIds`).',
    'BodyValidationProblem',
    'UnknownProductsProblem',
  )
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

  @Get()
  @ApiProblemResponse(
    HttpStatus.BAD_REQUEST,
    'A query parameter is invalid or unknown, the cursor is malformed, or `sort` contradicts the cursor.',
    'ParameterValidationProblem',
  )
  @ApiProblemResponse(
    HttpStatus.FORBIDDEN,
    "A Customer filtered by another Customer's id.",
    'ProblemDetails',
  )
  @ApiOkResponse({
    description:
      'A page of Orders, newest first unless `sort` or the cursor says otherwise. A Customer lists only their own; Staff lists all.',
    standardSchema: orderPageSchema,
  })
  async list(
    @CurrentUser() caller: AuthUser,
    @Query({ schema: listOrdersQuerySchema }) query: ListOrdersQuery,
  ): Promise<OrderPage> {
    return this.orders.list(caller, query);
  }

  @Get(':id')
  @ApiProblemResponse(
    HttpStatus.BAD_REQUEST,
    'The id is not a UUID.',
    'ParameterValidationProblem',
  )
  @ApiProblemResponse(
    HttpStatus.NOT_FOUND,
    "No such Order, or, for a Customer, another Customer's Order.",
    'ProblemDetails',
  )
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

  @Post(':id/pay')
  @ApiTransition({
    ok: 'The Order, now Paid.',
    forbidden: 'Only Staff pays an Order.',
    conflict: 'The Order is not Pending.',
  })
  async pay(
    @CurrentUser() caller: AuthUser,
    @Param('id', { schema: orderIdSchema }) id: string,
  ): Promise<Order> {
    return this.orders.transition(caller, id, OrderAction.Pay);
  }

  @Post(':id/ship')
  @ApiTransition({
    ok: 'The Order, now Shipped.',
    forbidden: 'Only Staff ships an Order.',
    conflict: 'The Order is not Paid.',
  })
  async ship(
    @CurrentUser() caller: AuthUser,
    @Param('id', { schema: orderIdSchema }) id: string,
  ): Promise<Order> {
    return this.orders.transition(caller, id, OrderAction.Ship);
  }

  @Post(':id/deliver')
  @ApiTransition({
    ok: 'The Order, now Delivered.',
    forbidden: 'Only Staff delivers an Order.',
    conflict: 'The Order is not Shipped.',
  })
  async deliver(
    @CurrentUser() caller: AuthUser,
    @Param('id', { schema: orderIdSchema }) id: string,
  ): Promise<Order> {
    return this.orders.transition(caller, id, OrderAction.Deliver);
  }

  @Post(':id/cancel')
  @ApiTransition({
    ok: "The Order, now Cancelled, with `cancelledBy` from the caller's role.",
    forbidden:
      'A Customer cancels only a Pending Order; a Paid one only Staff.',
    conflict: 'The Order is neither Pending nor Paid.',
  })
  async cancel(
    @CurrentUser() caller: AuthUser,
    @Param('id', { schema: orderIdSchema }) id: string,
  ): Promise<Order> {
    return this.orders.transition(caller, id, OrderAction.Cancel);
  }
}
