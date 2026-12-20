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
import {
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
} from '@nestjs/swagger';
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
  summary: string;
  description: string;
  ok: string;
  forbidden: string;
  conflict: string;
}): MethodDecorator {
  return applyDecorators(
    HttpCode(HttpStatus.OK),
    ApiOperation({ summary: docs.summary, description: docs.description }),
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
  @ApiOperation({
    summary: 'Place an Order (Customer)',
    description:
      'Prices and Product names come from the Catalog, not the body. The Order starts Pending and belongs to the Customer in the token.',
  })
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
  @ApiOperation({
    summary: 'List Orders',
    description:
      'A Customer lists only their own Orders; Staff lists every Order and may filter by `customerId`.',
  })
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
  @ApiOperation({ summary: 'Read an Order' })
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
    summary: 'Pay a Pending Order (Staff)',
    description: 'Moves a Pending Order to Paid. Only Staff may pay.',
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
    summary: 'Ship a Paid Order (Staff)',
    description: 'Moves a Paid Order to Shipped. Only Staff may ship.',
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
    summary: 'Deliver a Shipped Order (Staff)',
    description:
      'Moves a Shipped Order to Delivered, which is final. Only Staff may deliver.',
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
    summary: 'Cancel a Pending or Paid Order',
    description:
      'A Customer cancels their own Pending Order; Staff cancels a Pending or Paid one. Cancelled is final.',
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
