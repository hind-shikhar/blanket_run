import { beforeEach, describe, expect, it } from 'vitest';
import { MiniDdb } from '../../../../scripts/lib/mini-ddb.js';
import { key, type Bundle, type HubStock, type LedgerEvent } from '../../../../packages/domain/src/index.js';
import { hubsItems } from '../../../../packages/fixtures/src/hubs.js';
import { ledgerItems } from '../../../../packages/fixtures/src/ledger.js';
import { makeCreateBundleCore } from '../core.js';

const TABLE = 'BlanketRun';

let store: MiniDdb;
let core: ReturnType<typeof makeCreateBundleCore>;
let evtSeq: number;

beforeEach(() => {
  evtSeq = 0;
  store = new MiniDdb(TABLE);
  store.seed([...hubsItems(), ...ledgerItems()]);
  core = makeCreateBundleCore({
    ddb: store as never,
    table: TABLE,
    now: () => new Date('2026-12-18T12:30:00.000Z'),
    newBundleId: () => 'b-new-1',
    newBundleCode: () => 'B-9Z1',
    newEventId: () => `E-BND-${++evtSeq}`,
  });
});

describe('createBundle', () => {
  it('moves available -> allocated, creates an AVAILABLE bundle with GSI1, and writes ledger events', async () => {
    const res = await core.createBundle({
      hubId: 'H-CONNAUGHT',
      items: JSON.stringify([
        { category: 'BLANKET', size: 'ADULT', qty: 20 },
        { category: 'JACKET', size: 'CHILD', qty: 5 },
      ]),
      actor: 'hub-mgr-1',
    });

    expect(res.ok).toBe(true);
    const created = JSON.parse(res.data!) as Bundle;
    expect(created.code).toBe('B-9Z1');
    expect(created.totalQty).toBe(25);
    expect(created.status).toBe('AVAILABLE');

    const blanketStock = store.get(
      key.hubStock('H-CONNAUGHT', 'BLANKET', 'ADULT').PK,
      key.hubStock('H-CONNAUGHT', 'BLANKET', 'ADULT').SK,
    ) as HubStock;
    expect(blanketStock.available).toBe(40);
    expect(blanketStock.allocated).toBe(60);

    const jacketStock = store.get(
      key.hubStock('H-CONNAUGHT', 'JACKET', 'CHILD').PK,
      key.hubStock('H-CONNAUGHT', 'JACKET', 'CHILD').SK,
    ) as HubStock;
    expect(jacketStock.available).toBe(20);
    expect(jacketStock.allocated).toBe(15);

    const bundleItem = store.get(
      key.bundle('H-CONNAUGHT', 'b-new-1').PK,
      key.bundle('H-CONNAUGHT', 'b-new-1').SK,
    ) as Record<string, unknown>;
    expect(bundleItem.GSI1PK).toBe('STATUS#AVAILABLE#DELHI_NCR');

    const evtKey = key.ledger('H-CONNAUGHT', '2026-12-18T12:30:00.000Z', 'E-BND-1');
    const evt = store.get(evtKey.PK, evtKey.SK) as LedgerEvent;
    expect(evt.type).toBe('BUNDLE_CREATED');
    expect(evt.delta).toBe(20);
  });

  it('rolls back and returns INSUFFICIENT_STOCK with actual availableQty when stock is too low', async () => {
    const res = await core.createBundle({
      hubId: 'H-ROHINI-7',
      items: [
        { category: 'BLANKET', size: 'ADULT', qty: 10 },
        { category: 'JACKET', size: 'ADULT', qty: 9 }, // only 4 available on H-ROHINI-7
      ],
    });

    expect(res.ok).toBe(false);
    expect(res.error?.code).toBe('INSUFFICIENT_STOCK');
    const ctx = JSON.parse(res.error?.context ?? '{}') as {
      sku: string;
      requestedQty: number;
      availableQty: number;
    };
    expect(ctx.sku).toBe('JACKET#ADULT');
    expect(ctx.requestedQty).toBe(9);
    expect(ctx.availableQty).toBe(4);

    // Atomic rollback: blankets must NOT have been decremented either.
    const blanketStock = store.get(
      key.hubStock('H-ROHINI-7', 'BLANKET', 'ADULT').PK,
      key.hubStock('H-ROHINI-7', 'BLANKET', 'ADULT').SK,
    ) as HubStock;
    expect(blanketStock.available).toBe(310);
    expect(blanketStock.allocated).toBe(30);
    expect(store.get(key.bundle('H-ROHINI-7', 'b-new-1').PK, key.bundle('H-ROHINI-7', 'b-new-1').SK)).toBeUndefined();
  });
});
