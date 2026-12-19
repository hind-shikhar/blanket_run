/**
 * scripts/lib/mini-ddb.ts — OWNER: Shikhar.
 *
 * An in-memory stand-in for DynamoDBDocumentClient, good enough to drive the
 * REAL claim core: it evaluates the actual ConditionExpression strings that
 * amplify/functions/claim-bundle/transaction.ts emits, and it fails a
 * transaction the way DynamoDB does — all-or-nothing, with a CancellationReasons
 * array positioned by item index.
 *
 * ── WHAT THIS DOES AND DOES NOT PROVE ────────────────────────────────────────
 * PROVES: that the five conditions are written correctly, that the index->error
 *   mapping is right, that exactly one of N concurrent claimants wins, and that
 *   the idempotency gate behaves.
 * DOES NOT PROVE: DynamoDB's own atomicity or isolation. Only `race.ts
 *   --mode=lambda` against the sandbox proves that, and it must be run before
 *   the 19 Dec freeze. Do not let a green local run stand in for it.
 */

type Item = Record<string, any>;

const pk = (i: Item) => `${i.PK}\u0000${i.SK}`;

export class TransactionCanceledException extends Error {
  name = 'TransactionCanceledException';
  CancellationReasons: Array<{ Code?: string; Message?: string }>;
  constructor(reasons: Array<{ Code?: string; Message?: string }>) {
    super('Transaction cancelled, please refer cancellation reasons for specific reasons');
    this.CancellationReasons = reasons;
  }
}

export class ConditionalCheckFailedException extends Error {
  name = 'ConditionalCheckFailedException';
  constructor() {
    super('The conditional request failed');
  }
}

// ─── Expression evaluation ───────────────────────────────────────────────────

const OPS = ['<=', '>=', '<>', '=', '<', '>'] as const;

function resolveName(token: string, names?: Record<string, string>): string {
  return token.startsWith('#') ? (names?.[token] ?? token.slice(1)) : token;
}

function resolveValue(token: string, values?: Record<string, any>): any {
  if (token.startsWith(':')) return values?.[token];
  if (token.startsWith('#')) return undefined;
  return token;
}

/**
 * Supports exactly the grammar transaction.ts uses:
 *   attribute_not_exists(X) | attribute_exists(X) | #a <op> :v , joined by AND.
 * Anything else throws loudly rather than silently passing — a condition that
 * quietly evaluates true is how a race-condition bug ships.
 */
export function evaluateCondition(
  expr: string | undefined,
  item: Item | undefined,
  names?: Record<string, string>,
  values?: Record<string, any>,
): boolean {
  if (!expr) return true;

  return expr
    .split(/\s+AND\s+/i)
    .map((c) => c.trim().replace(/^\((.*)\)$/, '$1').trim())
    .every((clause) => {
      let m = /^attribute_not_exists\(\s*([#\w]+)\s*\)$/.exec(clause);
      if (m) return item?.[resolveName(m[1]!, names)] === undefined;

      m = /^attribute_exists\(\s*([#\w]+)\s*\)$/.exec(clause);
      if (m) return item?.[resolveName(m[1]!, names)] !== undefined;

      for (const op of OPS) {
        const idx = clause.indexOf(` ${op} `);
        if (idx === -1) continue;
        const lhs = clause.slice(0, idx).trim();
        const rhs = clause.slice(idx + op.length + 2).trim();
        const left = item?.[resolveName(lhs, names)];
        const right = rhs.startsWith(':') ? resolveValue(rhs, values) : item?.[resolveName(rhs, names)];
        if (left === undefined) return false;
        switch (op) {
          case '=': return left === right;
          case '<>': return left !== right;
          case '<': return left < right;
          case '<=': return left <= right;
          case '>': return left > right;
          case '>=': return left >= right;
        }
      }
      throw new Error(`mini-ddb cannot evaluate condition clause: "${clause}"`);
    });
}

/** Supports `SET a = :v, b = :w` and `ADD c :x, d :y`, in either order. */
export function applyUpdate(
  item: Item,
  expr: string,
  names?: Record<string, string>,
  values?: Record<string, any>,
): Item {
  const next = { ...item };
  const setMatch = /SET\s+(.*?)(?:\s+ADD\s+|$)/is.exec(expr);
  const addMatch = /ADD\s+(.*?)(?:\s+SET\s+|$)/is.exec(expr);

  if (setMatch?.[1]) {
    for (const assign of splitTop(setMatch[1])) {
      const [lhs, rhs] = assign.split('=').map((s) => s.trim());
      if (!lhs || !rhs) continue;
      next[resolveName(lhs, names)] = resolveValue(rhs, values);
    }
  }

  if (addMatch?.[1]) {
    for (const add of splitTop(addMatch[1])) {
      const [lhs, rhs] = add.split(/\s+/).map((s) => s.trim());
      if (!lhs || !rhs) continue;
      const attr = resolveName(lhs, names);
      next[attr] = (next[attr] ?? 0) + resolveValue(rhs, values);
    }
  }

  return next;
}

const splitTop = (s: string) => s.split(',').map((x) => x.trim()).filter(Boolean);

// ─── The store ───────────────────────────────────────────────────────────────

export class MiniDdb {
  private items = new Map<string, Item>();
  /** Counted so race.ts can show the capacity story honestly. */
  public stats = { gets: 0, puts: 0, updates: 0, queries: 0, transactions: 0, cancelled: 0 };

  constructor(public readonly table: string) {}

  seed(rows: Item[]) {
    for (const r of rows) this.items.set(pk(r), structuredClone(r));
  }

  all(): Item[] {
    return [...this.items.values()].map((i) => structuredClone(i));
  }

  get(PK: string, SK: string): Item | undefined {
    const v = this.items.get(`${PK}\u0000${SK}`);
    return v ? structuredClone(v) : undefined;
  }

  reset() {
    this.items.clear();
    this.stats = { gets: 0, puts: 0, updates: 0, queries: 0, transactions: 0, cancelled: 0 };
  }

  /** Mimics DynamoDBDocumentClient.send for the commands the claim core uses. */
  async send(command: any): Promise<any> {
    const kind: string = command?.constructor?.name ?? '';
    const input = command.input ?? {};

    if (kind.startsWith('Get')) {
      this.stats.gets++;
      const k = input.Key;
      return { Item: this.get(k.PK, k.SK) };
    }

    if (kind.startsWith('Put')) {
      this.stats.puts++;
      const existing = this.items.get(pk(input.Item));
      if (!evaluateCondition(input.ConditionExpression, existing, input.ExpressionAttributeNames, input.ExpressionAttributeValues)) {
        throw new ConditionalCheckFailedException();
      }
      this.items.set(pk(input.Item), structuredClone(input.Item));
      return {};
    }

    if (kind.startsWith('Update')) {
      this.stats.updates++;
      const k = `${input.Key.PK}\u0000${input.Key.SK}`;
      const existing = this.items.get(k);
      if (!evaluateCondition(input.ConditionExpression, existing, input.ExpressionAttributeNames, input.ExpressionAttributeValues)) {
        throw new ConditionalCheckFailedException();
      }
      const base = existing ?? { ...input.Key };
      this.items.set(k, applyUpdate(base, input.UpdateExpression, input.ExpressionAttributeNames, input.ExpressionAttributeValues));
      return {};
    }

    if (kind.startsWith('Delete')) {
      this.items.delete(`${input.Key.PK}\u0000${input.Key.SK}`);
      return {};
    }

    if (kind.startsWith('BatchGet')) {
      this.stats.gets++;
      const req = input.RequestItems?.[this.table];
      const found = (req?.Keys ?? []).map((k: Item) => this.get(k.PK, k.SK)).filter(Boolean);
      return { Responses: { [this.table]: found } };
    }

    if (kind.startsWith('Query')) {
      this.stats.queries++;
      return this.query(input);
    }

    if (kind.startsWith('TransactWrite')) {
      return this.transact(input);
    }

    throw new Error(`mini-ddb does not implement ${kind}`);
  }

  private query(input: any) {
    const values = input.ExpressionAttributeValues ?? {};
    const names = input.ExpressionAttributeNames ?? {};
    const expr: string = input.KeyConditionExpression ?? '';
    const index = input.IndexName;
    const pkAttr = index === 'GSI1' ? 'GSI1PK' : 'PK';
    const skAttr = index === 'GSI1' ? 'GSI1SK' : 'SK';

    const pkMatch = new RegExp(`(?:#?\\w+|${pkAttr})\\s*=\\s*(:\\w+)`).exec(expr);
    const pkValue = pkMatch ? values[pkMatch[1]!] : undefined;
    const beginsMatch = /begins_with\(\s*[#\w]+\s*,\s*(:\w+)\s*\)/.exec(expr);
    const prefix = beginsMatch ? values[beginsMatch[1]!] : undefined;
    void names;

    let items = [...this.items.values()].filter((i) => i[pkAttr] === pkValue);
    if (prefix) items = items.filter((i) => typeof i[skAttr] === 'string' && i[skAttr].startsWith(prefix));
    items.sort((a, b) => String(a[skAttr]).localeCompare(String(b[skAttr])));
    if (input.ScanIndexForward === false) items.reverse();
    if (input.Limit) items = items.slice(0, input.Limit);

    return { Items: items.map((i) => structuredClone(i)), Count: items.length };
  }

  /**
   * All-or-nothing. Every condition is evaluated against the SAME snapshot and
   * the writes are applied synchronously, with no await in between — which is
   * what makes this a faithful stand-in for DynamoDB's isolation under
   * JavaScript's single-threaded scheduler.
   */
  private transact(input: any) {
    this.stats.transactions++;
    const entries: any[] = input.TransactItems ?? [];

    const reasons = entries.map((e) => {
      const op = e.Update ?? e.Put ?? e.Delete ?? e.ConditionCheck;
      const k = e.Put ? pk(e.Put.Item) : `${op.Key.PK}\u0000${op.Key.SK}`;
      const existing = this.items.get(k);
      const okay = evaluateCondition(op.ConditionExpression, existing, op.ExpressionAttributeNames, op.ExpressionAttributeValues);
      return okay ? { Code: 'None' } : { Code: 'ConditionalCheckFailed', Message: 'The conditional request failed' };
    });

    if (reasons.some((r) => r.Code === 'ConditionalCheckFailed')) {
      this.stats.cancelled++;
      throw new TransactionCanceledException(reasons);
    }

    for (const e of entries) {
      if (e.Put) {
        this.items.set(pk(e.Put.Item), structuredClone(e.Put.Item));
      } else if (e.Update) {
        const k = `${e.Update.Key.PK}\u0000${e.Update.Key.SK}`;
        const base = this.items.get(k) ?? { ...e.Update.Key };
        this.items.set(k, applyUpdate(base, e.Update.UpdateExpression, e.Update.ExpressionAttributeNames, e.Update.ExpressionAttributeValues));
      } else if (e.Delete) {
        this.items.delete(`${e.Delete.Key.PK}\u0000${e.Delete.Key.SK}`);
      }
    }

    return {};
  }
}
