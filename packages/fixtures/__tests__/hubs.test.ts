import { describe, expect, it } from 'vitest';
import { sku } from '../../domain/src/index.js';
import {
  HUBS,
  HUB_BUNDLES,
  HUB_STOCK,
  LEDGER_EVENTS,
  load,
} from '../src/index.js';

describe('hub and ledger fixtures', () => {
  it('loads hubs and ledger slices with zero duplicate PK/SK keys alongside contention', () => {
    const items = load(['contention', 'hubs', 'ledger']);
    expect(items.length).toBeGreaterThan(0);

    const seenKeys = new Set<string>();
    for (const item of items) {
      const k = `${String(item.PK)}::${String(item.SK)}`;
      expect(seenKeys.has(k)).toBe(false);
      seenKeys.add(k);
    }

    const hubItems = load(['hubs']);
    expect(hubItems.some((i) => i.PK === 'HUB#H-ROHINI-7' && i.SK === 'META' && i.GSI1PK === 'ORG#HUB#DELHI_NCR')).toBe(true);
    expect(hubItems.some((i) => i.PK === 'HUB#H-CONNAUGHT' && i.SK === 'BUNDLE#b-4f3' && i.GSI1PK === 'STATUS#AVAILABLE#DELHI_NCR')).toBe(true);
  });

  it('keeps every hub in Delhi NCR', () => {
    expect(HUBS).toHaveLength(4);
    for (const hub of HUBS) {
      expect(hub.city).toBe('DELHI_NCR');
      expect(hub.address).toContain('New Delhi');
    }
  });

  it('satisfies the §5 stock invariant across all seeded hub SKUs', () => {
    const intakeByKey = new Map<string, number>();
    const deliveredByKey = new Map<string, number>();

    for (const evt of LEDGER_EVENTS) {
      const k = `${evt.hubId}::${evt.sku}`;
      if (evt.type === 'INTAKE') {
        intakeByKey.set(k, (intakeByKey.get(k) ?? 0) + (evt.delta ?? 0));
      } else if (evt.type === 'DELIVERED') {
        deliveredByKey.set(k, (deliveredByKey.get(k) ?? 0) + Math.abs(evt.delta ?? 0));
      }
    }

    for (const row of HUB_STOCK) {
      const k = `${row.hubId}::${sku(row.category, row.size)}`;
      const delivered = deliveredByKey.get(k) ?? 0;
      const accounted = row.available + row.allocated + row.committed + delivered;
      expect(accounted).toBe(intakeByKey.get(k) ?? 0);
    }

    expect(HUB_BUNDLES.length).toBe(7);
  });
});
