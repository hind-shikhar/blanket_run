/**
 * packages/domain/errors.ts — the frozen error contract (MASTER_PLAN §6).
 *
 * OWNER: Parth. Written here on 18 Dec as the v0 contract because the repo was
 * empty and every other workstream compiles against it; Parth owns all further
 * edits. See docs/HANDOFF.md.
 *
 * Seven v1 codes. An unhandled code must be a COMPILE error in the frontend,
 * not a runtime surprise — that is the whole point of the union type.
 */

export const ERROR_CODES = [
  'ALREADY_CLAIMED',
  'REQUEST_CHANGED',
  'INSUFFICIENT_STOCK',
  'RUN_ALREADY_EXISTS',
  'STALE_VERSION',
  'NOT_AUTHORIZED',
  'IDEMPOTENT_REPLAY',
  // '[v2]' HOLD_EXPIRED — holds are cut from v1 (§0).
] as const;

export type ErrorCode = (typeof ERROR_CODES)[number];

/** Context carried back with a failure so the UI can render a real recovery state. */
export interface ErrorContext {
  /** ALREADY_CLAIMED: who won and when, so the loser sees a person, not a toast. */
  claimedBy?: string;
  claimedAt?: string;
  /** REQUEST_CHANGED: the version the caller should re-read and the new line items. */
  currentVersion?: number;
  /** INSUFFICIENT_STOCK: what is actually there right now. */
  availableQty?: number;
  requestedQty?: number;
  /** Free-form breadcrumbs — bundleId, requestId, sku. Never log PII here. */
  bundleId?: string;
  requestId?: string;
  sku?: string;
  [k: string]: unknown;
}

export interface AppError {
  code: ErrorCode;
  message: string;
  context?: ErrorContext;
}

/** Every mutation returns this shape. Never throw across the AppSync boundary. */
export type Result<T> =
  | { ok: true; data: T; error?: never }
  | { ok: false; data?: never; error: AppError };

export const ok = <T>(data: T): Result<T> => ({ ok: true, data });

export const fail = <T = never>(
  code: ErrorCode,
  message: string,
  context?: ErrorContext,
): Result<T> => ({ ok: false, error: { code, message, context } });

/** Human copy per code. The UI may override; this is the fallback. */
export const ERROR_MESSAGES: Record<ErrorCode, string> = {
  ALREADY_CLAIMED: 'Another volunteer claimed this bundle first.',
  REQUEST_CHANGED: 'The shelter changed this request while you were deciding.',
  INSUFFICIENT_STOCK: 'The hub does not have that much stock allocated any more.',
  RUN_ALREADY_EXISTS: 'You already have a run for this pickup.',
  STALE_VERSION: 'You were looking at an out-of-date version. Reload and try again.',
  NOT_AUTHORIZED: 'Your role does not allow this action.',
  IDEMPOTENT_REPLAY: 'This request was already processed; returning the original result.',
};

export function isErrorCode(x: unknown): x is ErrorCode {
  return typeof x === 'string' && (ERROR_CODES as readonly string[]).includes(x);
}
