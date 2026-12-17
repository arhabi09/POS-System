import { z } from 'zod';

/** Respons sukses satu data sesuai TDD 05. Field lain, termasuk `success`, ditolak. */
export function dataEnvelope<T extends z.ZodType>(schema: T) {
  return z.strictObject({ data: schema, requestId: z.string() });
}

export const pageInfoSchema = z.strictObject({
  nextCursor: z.string().nullable(),
  hasMore: z.boolean(),
});
export type PageInfo = z.infer<typeof pageInfoSchema>;

/** Respons daftar dengan cursor pagination sesuai TDD 05. */
export function pageEnvelope<T extends z.ZodType>(item: T) {
  return z.strictObject({ data: z.array(item), page: pageInfoSchema, requestId: z.string() });
}

export const errorBodySchema = z.object({
  code: z.string().min(1),
  message: z.string(),
  details: z.record(z.string(), z.unknown()).nullable(),
});
export type ErrorBody = z.infer<typeof errorBodySchema>;

export const errorEnvelopeSchema = z.strictObject({
  error: errorBodySchema,
  requestId: z.string(),
});
