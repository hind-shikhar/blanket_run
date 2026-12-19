/**
 * amplify/functions/shared/lambda-util.ts — OWNER: Shikhar (platform).
 *
 * The plumbing every Lambda needs and nobody should write twice: one DynamoDB
 * client per container, the frozen {ok,data,error} envelope from §6, a ledger
 * event builder, and catalogue validation.
 *
 * Deliberately thin. Business rules live in each owner's handler, because §9
 * assigns the rules to people, not to a shared file nobody owns.
 */

import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';
import { randomUUID } from 'node:crypto';
import {
  key,
  CATEGORIES,
  SIZES,
  CONDITIONS,
  type Category,
  type Size,
  type Condition,
  type LineItem,
  type ErrorCode,
} from '@blanket-run/domain';

/** One client per container, not one per invocation. */
export const ddb = DynamoDBDocumentClient.from(
  new DynamoDBClient({}),
  { marshallOptions: { removeUndefinedValues: true } },
);

export const TABLE = process.env['BLANKET_RUN_TABLE'] ?? 'BlanketRun';

/** The §6 envelope. `data` travels as AWSJSON, so it is stringified here once. */
/** What AppSync accepts for an AWSJSON field. Mirrors Amplify's generated `Json`. */
export type Json = string | number | boolean | object | unknown[] | null;

export interface Envelope {
  ok: boolean;
  /** AWSJSON. A plain value: AppSync does the JSON encoding, exactly once. */
  data: Json;
  error: { code: string; message: string; context: Json } | null;
}

export const ok = (data: Json): Envelope => ({
  ok: true,
  // NOT JSON.stringify: AWSJSON is serialised by AppSync. Stringifying here
  // double-encodes, and the client's JSON.parse then yields a string.
  data,
  error: null,
});

export const fail = (
  code: ErrorCode | 'VALIDATION' | 'NOT_FOUND',
  message: string,
  context?: Json,
): Envelope => ({
  ok: false,
  data: null,
  error: { code, message, context: context === undefined ? null : context },
});

// ─── Ledger (§2 rule 2: every state change writes an event, same transaction) ─

export type LedgerType =
  | 'INTAKE'
  | 'INTAKE_RECYCLE'
  | 'BUNDLE_CREATED'
  | 'BUNDLE_SPLIT'
  | 'CLAIMED'
  | 'RUN_STARTED'
  | 'DELIVERED'
  | 'VARIANCE'
  | 'REQUEST_AMENDED';

export function ledgerPut(params: {
  hubId: string;
  type: LedgerType;
  at: string;
  sku?: string;
  delta?: number;
  actor?: string;
  runId?: string;
  reason?: string;
  bundleId?: string;
  requestId?: string;
}) {
  const eventId = randomUUID();
  return {
    Put: {
      TableName: TABLE,
      Item: {
        ...key.ledger(params.hubId, params.at, eventId),
        eventId,
        type: params.type,
        hubId: params.hubId,
        at: params.at,
        ...(params.sku !== undefined ? { sku: params.sku } : {}),
        ...(params.delta !== undefined ? { delta: params.delta } : {}),
        ...(params.actor !== undefined ? { actor: params.actor } : {}),
        ...(params.runId !== undefined ? { runId: params.runId } : {}),
        ...(params.reason !== undefined ? { reason: params.reason } : {}),
        ...(params.bundleId !== undefined ? { bundleId: params.bundleId } : {}),
        ...(params.requestId !== undefined ? { requestId: params.requestId } : {}),
      },
    },
  };
}

// ─── Catalogue validation (§5: keep it small) ───────────────────────────────

export const isCategory = (v: string): v is Category =>
  (CATEGORIES as readonly string[]).includes(v);
export const isSize = (v: string): v is Size => (SIZES as readonly string[]).includes(v);
export const isCondition = (v: string): v is Condition =>
  (CONDITIONS as readonly string[]).includes(v);

/**
 * `items` arrives as AWSJSON. Never trust its shape: a bad qty here becomes a
 * wrong stock counter, and §3.4 says stock accuracy must be provable.
 */
export function parseLineItems(raw: unknown): LineItem[] | string {
  let parsed: unknown = raw;
  if (typeof raw === 'string') {
    try {
      parsed = JSON.parse(raw);
    } catch {
      return 'items is not valid JSON';
    }
  }
  if (!Array.isArray(parsed) || parsed.length === 0) return 'items must be a non-empty array';

  const out: LineItem[] = [];
  for (const [i, it] of parsed.entries()) {
    const o = it as Record<string, unknown>;
    const category = String(o['category'] ?? '');
    const size = String(o['size'] ?? '');
    const qty = Number(o['qty']);
    if (!isCategory(category)) return `items[${i}].category is not in the catalogue: ${category}`;
    if (!isSize(size)) return `items[${i}].size is not in the catalogue: ${size}`;
    if (!Number.isInteger(qty) || qty <= 0) return `items[${i}].qty must be a positive integer`;
    out.push({ category, size, qty });
  }

  // Two lines with the same SKU would produce two ADDs on one row in one
  // transaction, which DynamoDB rejects outright. Merge them instead.
  const merged = new Map<string, LineItem>();
  for (const li of out) {
    const k = `${li.category}#${li.size}`;
    const prev = merged.get(k);
    merged.set(k, prev ? { ...li, qty: prev.qty + li.qty } : li);
  }
  return [...merged.values()];
}

/** Cancellation reasons, read the same way claimBundle reads them (§3.1). */
export function firstFailedIndex(
  reasons: Array<{ Code?: string } | null | undefined> | undefined,
): number {
  if (!reasons) return -1;
  return reasons.findIndex((r) => r?.Code && r.Code !== 'None');
}

export const nowIso = () => new Date().toISOString();
