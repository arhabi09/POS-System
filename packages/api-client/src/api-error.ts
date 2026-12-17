/** Kode error yang dibuat klien ketika server tidak memberi error envelope. */
export const CLIENT_ERROR_CODES = {
  networkUnavailable: 'NETWORK_UNAVAILABLE',
  networkTimeout: 'NETWORK_TIMEOUT',
  invalidResponse: 'NETWORK_INVALID_RESPONSE',
} as const;

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details: Record<string, unknown> | null = null,
    readonly requestId: string | null = null,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}
