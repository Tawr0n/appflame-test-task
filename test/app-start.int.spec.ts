import { describe, expect, it } from 'vitest';
import { createTestApp } from './support/app.js';

describe('app start', () => {
  it('fails on an invalid environment and names the variable', async () => {
    await expect(createTestApp({ DB_POOL_MAX: 'many' })).rejects.toThrow(
      /DB_POOL_MAX/,
    );
  });
});
