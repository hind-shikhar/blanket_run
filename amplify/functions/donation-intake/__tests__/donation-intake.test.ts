import { beforeEach, describe, expect, it } from 'vitest';
import { MiniDdb } from '../../../../scripts/lib/mini-ddb.js';
import { key, type HubStock, type LedgerEvent } from '../../../../packages/domain/src/index.js';
import { hubsItems } from '../../../../packages/fixtures/src/hubs.js';
import { ledgerItems } from '../../../../packages/fixtures/src/ledger.js';
import { makeDonationIntakeCore } from '../core.js';

const TABLE = 'BlanketRun';

let store: MiniDdb;
let core: ReturnType<typeof makeDonationIntakeCore>;

beforeEach(() => {
  store = new MiniDdb(TABLE);
  store.seed([...hubsItems(), ...ledgerItems()]);
  core = makeDonationIntakeCore({
    ddb: store as never,
    table: TABLE,
    now: () => new Date('2026-12-18T12:00:00.000Z'),
    newEventId: () => 'E-TEST-01',
  });
});

describe('createDonationIntake', () => {
  it('increments existing STOCK# available counter and appends an INTAKE ledger event', async () => {
    const before = store.get(
      key.hubStock('H-ROHINI-7', 'JACKET', 'ADULT').PK,
      key.hubStock('H-ROHINI-7', 'JACKET', 'ADULT').SK,
    ) as HubStock;
    expect(before.available).toBe(4);

    const res = await core.createDonationIntake({
      hubId: 'H-ROHINI-7',
      category: 'JACKET',
      size: 'ADULT',
      condition: 'GOOD',
      qty: 12,
      actor: 'hub-mgr-4',
    });

    expect(res.ok).toBe(true);
    const payload = JSON.parse(res.data!) as { recycled: boolean; stock: HubStock };
    expect(payload.recycled).toBe(false);
    expect(payload.stock.available).toBe(16);
    expect(payload.stock.version).toBe(2);

    const ledgerKey = key.ledger('H-ROHINI-7', '2026-12-18T12:00:00.000Z', 'E-TEST-01');
    const evt = store.get(ledgerKey.PK, ledgerKey.SK) as LedgerEvent;
    expect(evt.type).toBe('INTAKE');
    expect(evt.delta).toBe(12);
    expect(evt.sku).toBe('JACKET#ADULT');
  });

  it('creates a new STOCK# row when a SKU arrives at a hub for the first time', async () => {
    const res = await core.createDonationIntake({
      hubId: 'H-CONNAUGHT',
      category: 'SLEEPING_BAG',
      size: 'ADULT',
      condition: 'NEW',
      qty: 15,
    });

    expect(res.ok).toBe(true);
    const sk = key.hubStock('H-CONNAUGHT', 'SLEEPING_BAG', 'ADULT');
    const row = store.get(sk.PK, sk.SK) as HubStock;
    expect(row.available).toBe(15);
    expect(row.allocated).toBe(0);
    expect(row.committed).toBe(0);
  });

  it('routes WORN donations to recycling with zero dispatchable stock delta', async () => {
    const res = await core.createDonationIntake({
      hubId: 'H-ROHINI-7',
      category: 'JACKET',
      size: 'ADULT',
      condition: 'WORN',
      qty: 8,
    });

    expect(res.ok).toBe(true);
    const payload = JSON.parse(res.data!) as { recycled: boolean };
    expect(payload.recycled).toBe(true);

    const sk = key.hubStock('H-ROHINI-7', 'JACKET', 'ADULT');
    const row = store.get(sk.PK, sk.SK) as HubStock;
    expect(row.available).toBe(4);

    const ledgerKey = key.ledger('H-ROHINI-7', '2026-12-18T12:00:00.000Z', 'E-TEST-01');
    const evt = store.get(ledgerKey.PK, ledgerKey.SK) as LedgerEvent;
    expect(evt.delta).toBe(0);
  });

  it('rejects non-positive quantities', async () => {
    const res = await core.createDonationIntake({
      hubId: 'H-ROHINI-7',
      category: 'BLANKET',
      size: 'ADULT',
      condition: 'GOOD',
      qty: 0,
    });

    expect(res.ok).toBe(false);
    expect(res.error?.code).toBe('INSUFFICIENT_STOCK');
  });
});
