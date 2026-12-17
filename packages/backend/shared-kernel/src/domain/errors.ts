export type ErrorKind =
  | 'domain'
  | 'validation'
  | 'authorization'
  | 'not_found'
  | 'conflict'
  | 'infrastructure'
  | 'external_service';

export type ErrorDetails = Record<string, unknown> | null;

/**
 * Akar error aplikasi sesuai TDD 02. `code` stabil dan dipakai klien,
 * `kind` dipetakan ke status HTTP oleh lapisan presentation.
 */
export abstract class AppError extends Error {
  abstract readonly kind: ErrorKind;

  constructor(
    readonly code: string,
    message: string,
    readonly details: ErrorDetails = null,
    options?: { cause?: unknown },
  ) {
    super(message, options);
    this.name = new.target.name;
  }
}

export class DomainError extends AppError {
  readonly kind = 'domain';
}

export class ValidationError extends AppError {
  readonly kind = 'validation';
}

export class AuthorizationError extends AppError {
  readonly kind = 'authorization';
}

export class NotFoundError extends AppError {
  readonly kind = 'not_found';
}

export class ConflictError extends AppError {
  readonly kind = 'conflict';
}

export class InfrastructureError extends AppError {
  readonly kind = 'infrastructure';
}

export class ExternalServiceError extends AppError {
  readonly kind = 'external_service';
}
