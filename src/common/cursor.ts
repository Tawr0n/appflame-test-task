import { z } from 'zod';

/** Which way a keyset page walks its key. */
export const SortDirection = {
  Asc: 'asc',
  Desc: 'desc',
} as const;
export type SortDirection = (typeof SortDirection)[keyof typeof SortDirection];

/**
 * Where a keyset page ends: the last `id` it returned, and the direction of
 * the walk, so the next page needs no `sort`.
 */
export const keysetCursorSchema = z.strictObject({
  id: z.uuid(),
  dir: z.enum(SortDirection),
});
export type KeysetCursor = z.infer<typeof keysetCursorSchema>;

/**
 * The `cursor` query parameter: base64url-encoded JSON of a
 * `KeysetCursor`. Opaque to clients, but not a security measure: it only
 * says where to continue. Anything that does not decode and parse is one
 * issue on the parameter, a `400`.
 */
export const cursorParamSchema = z.base64url().transform((value, context) => {
  const cursor = keysetCursorSchema.safeParse(parseJson(value));
  if (!cursor.success) {
    context.addIssue({ code: 'custom', message: 'Invalid cursor' });
    return z.NEVER;
  }
  return cursor.data;
});

/** The `cursor` value that continues after `cursor`. */
export function encodeCursor(cursor: KeysetCursor): string {
  return Buffer.from(JSON.stringify(cursor), 'utf8').toString('base64url');
}

/** The JSON a base64url string holds, or `undefined` if it holds none. */
function parseJson(base64url: string): unknown {
  try {
    return JSON.parse(Buffer.from(base64url, 'base64url').toString('utf8'));
  } catch {
    return undefined;
  }
}
