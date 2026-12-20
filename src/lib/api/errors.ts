export type ErrorCode =
  | 'validation_error' | 'unauthenticated' | 'forbidden' | 'not_found' | 'conflict'
  | 'verification_required' | 'mfa_required' | 'insufficient_bytes' | 'payload_too_large' | 'rate_limited' | 'precondition_failed' | 'internal_error' | 'service_unavailable';

const STATUS: Record<ErrorCode, number> = {
  validation_error: 422, unauthenticated: 401, forbidden: 403, not_found: 404, conflict: 409,
  verification_required: 403, mfa_required: 403, insufficient_bytes: 402, payload_too_large: 413, rate_limited: 429, precondition_failed: 412, internal_error: 500, service_unavailable: 503
};

export class ApiError extends Error {
  readonly status: number;
  constructor(readonly code: ErrorCode, message: string, readonly details?: unknown) {
    super(message);
    this.status = STATUS[code];
  }
}
