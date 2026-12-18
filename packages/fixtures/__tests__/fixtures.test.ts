import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildFixtureItems,
  loadFixtures,
  parseLoaderArgs,
  parseOnlyFlag,
} from '../index.ts';
import { verifyStockInvariant } from '../ddb.ts';
import { bundles, hubStock } from '../hubs.ts';
import { ledgerEvents } from '../ledger.ts';
import { resetState } from '../../../scripts/reset.ts';

test('§5 stock invariant holds across all seed hubs and SKUs', () => {
  const report = verifyStockInvariant(hubStock, bundles, ledgerEvents);
  assert.equal(report.ok, true);
  assert.equal(report.checkedSkus, 8);
  assert.deepEqual(report.violations, []);
});

test('fixture loader parses --only slicing and rejects unknown slices', async () => {
  assert.deepEqual(parseOnlyFlag('hubs,ledger'), ['hubs', 'ledger']);
  assert.throws(() => parseOnlyFlag('hubs,unknown'), /Unknown fixture slice/);

  const opts = parseLoaderArgs(['--only=hubs,shelters', '--dry-run']);
  assert.deepEqual(opts.only, ['hubs', 'shelters']);
  assert.equal(opts.dryRun, true);

  const res = await buildFixtureItems(['hubs', 'ledger']);
  assert.deepEqual(res.slicesLoaded, ['hubs', 'ledger']);
  assert.deepEqual(res.slicesSkipped, []);
  assert.equal(res.invariantOk, true);
  assert.ok(res.items.some((i) => i.PK === 'HUB#hub-1' && i.SK === 'META'));
  assert.ok(
    res.items.some(
      (i) =>
        i.PK === 'HUB#hub-1' &&
        i.SK === 'BUNDLE#b-4f2' &&
        i.GSI1PK === 'STATUS#AVAILABLE#DELHI'
    )
  );
});

test('reset script dry-run validates available slices and skips missing teammate slices', async () => {
  const res = await resetState({
    only: ['hubs', 'shelters', 'volunteers', 'ledger'],
    dryRun: true,
    region: 'ap-south-1',
  });
  assert.equal(res.invariantOk, true);
  assert.equal(res.deleted, 0);
  assert.ok(res.itemCount > 0);

  const loaded = await loadFixtures({
    only: ['hubs', 'ledger'],
    dryRun: true,
    region: 'ap-south-1',
  });
  assert.equal(loaded.invariantOk, true);
});
