/**
 * apps/web/src/fixtures.ts — the browser-side fallback.
 *
 * §8 decoupler: the app must render with no backend at all, so four people can
 * build screens before anything is deployed and so a demo survives a dropped
 * connection. These re-use packages/fixtures, which is the same data the table
 * is seeded with — a second, divergent set of mock data is how a UI ends up
 * working only against shapes the backend never produces.
 */

import { HUBS, hubsItems } from '@blanket-run/fixtures/hubs';
import { sheltersItems } from '@blanket-run/fixtures/shelters';
import { volunteersItems } from '@blanket-run/fixtures/volunteers';
import { ledgerItems } from '@blanket-run/fixtures/ledger';
import type { BundleView, RequestView, RunView, HubView, StockView, LedgerView } from './api.js';

const rows = <T,>(items: Array<Record<string, unknown>>, pred: (r: Record<string, unknown>) => boolean) =>
  items.filter(pred) as unknown as T[];

const hubAll = hubsItems();
const shelterAll = sheltersItems();
const volAll = volunteersItems();

export const hubs = (): HubView[] =>
  HUBS.map((h) => ({ hubId: h.hubId, name: h.name, address: h.address, lat: h.lat, lng: h.lng, city: 'DELHI_NCR' }));

export const stock = (hubId?: string): StockView[] =>
  rows<StockView>(hubAll, (r) =>
    String(r['SK']).startsWith('STOCK#') && (!hubId || r['hubId'] === hubId));

export const bundles = (hubId?: string): BundleView[] =>
  rows<BundleView>(hubAll, (r) =>
    String(r['SK']).startsWith('BUNDLE#') &&
    (!hubId || r['hubId'] === hubId) &&
    (hubId ? true : r['status'] === 'AVAILABLE'));

export const requests = (): RequestView[] =>
  rows<RequestView>(shelterAll, (r) => String(r['SK']).startsWith('REQ#'));

export const runs = (status?: string): RunView[] =>
  rows<RunView>(volAll, (r) =>
    String(r['SK']).startsWith('RUN#') && (!status || r['status'] === status));

export const ledger = (): LedgerView[] =>
  (ledgerItems() as unknown as LedgerView[]).slice().sort((a, b) => b.at.localeCompare(a.at));
