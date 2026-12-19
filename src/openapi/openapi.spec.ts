import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { openResponseObjects } from './openapi.js';

describe('openResponseObjects', () => {
  it('leaves a plain response object open', () => {
    const schema = z.object({ price: z.object({ amount: z.string() }) });

    expect(openResponseObjects(schema, { schemaType: 'output' })).toEqual({
      schema: {
        type: 'object',
        properties: {
          price: {
            type: 'object',
            properties: { amount: { type: 'string' } },
            required: ['amount'],
          },
        },
        required: ['price'],
      },
    });
  });

  it('keeps a strict response object closed', () => {
    const schema = z.strictObject({ id: z.string() });

    expect(
      openResponseObjects(schema, { schemaType: 'output' })?.schema,
    ).toMatchObject({ additionalProperties: false });
  });

  it('keeps the value schema of a record', () => {
    const schema = z.record(z.string(), z.int());

    expect(
      openResponseObjects(schema, { schemaType: 'output' })?.schema,
    ).toMatchObject({ additionalProperties: { type: 'integer' } });
  });

  it('keeps a field with a default required', () => {
    const schema = z.object({ status: z.string().default('pending') });

    expect(
      openResponseObjects(schema, { schemaType: 'output' })?.schema,
    ).toMatchObject({ required: ['status'] });
  });

  it('moves shared definitions into components', () => {
    const money = z.object({ amount: z.string() }).meta({ id: 'Money' });
    const schema = z.object({ unitPrice: money, total: money });

    expect(openResponseObjects(schema, { schemaType: 'output' })).toEqual({
      schema: {
        type: 'object',
        properties: {
          unitPrice: { $ref: '#/definitions/Money' },
          total: { $ref: '#/definitions/Money' },
        },
        required: ['unitPrice', 'total'],
      },
      components: {
        Money: {
          type: 'object',
          properties: { amount: { type: 'string' } },
          required: ['amount'],
        },
      },
    });
  });

  it('leaves request schemas to the default conversion', () => {
    const schema = z.strictObject({ id: z.string() });

    expect(openResponseObjects(schema, { schemaType: 'input' })).toBe(
      undefined,
    );
  });
});
