import { z } from 'zod';

/**
 * TDD 05 melarang field `success`. Field tambahan lain dibiarkan agar klien offline versi lama
 * tetap berfungsi ketika server menambah field baru.
 */
const noSuccessField = (value: Record<string, unknown>): boolean => !('success' in value);

/** Respons sukses satu data sesuai TDD 05. */
export function dataEnvelope<T extends z.ZodType>(schema: T) {
  return z
    .looseObject({ data: schema, requestId: z.string() })
    .refine(noSuccessField, { error: 'Field success tidak dipakai' });
}

export const pageInfoSchema = z.object({
  nextCursor: z.string().nullable(),
  hasMore: z.boolean(),
});
export type PageInfo = z.infer<typeof pageInfoSchema>;

/** Respons daftar dengan cursor pagination sesuai TDD 05. */
export function pageEnvelope<T extends z.ZodType>(item: T) {
  return z
    .looseObject({ data: z.array(item), page: pageInfoSchema, requestId: z.string() })
    .refine(noSuccessField, { error: 'Field success tidak dipakai' });
}

export const errorBodySchema = z.object({
  code: z.string().min(1),
  message: z.string(),
  details: z.record(z.string(), z.unknown()).nullable(),
});
export type ErrorBody = z.infer<typeof errorBodySchema>;

export const errorEnvelopeSchema = z
  .looseObject({ error: errorBodySchema, requestId: z.string() })
  .refine(noSuccessField, { error: 'Field success tidak dipakai' });
