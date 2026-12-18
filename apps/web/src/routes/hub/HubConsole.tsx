/**
 * apps/web/src/routes/hub/HubConsole.tsx — Collection Center (Hub) Console.
 *
 * Covers Kinjal's v1 workflows (W1 intake, W2 stock board + bundle builder,
 * §3.4 ledger activity feed) styled with @blanket-run/ui and Stitch's
 * Collection Center screens.
 */
import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AppShell,
  Banner,
  BrandHeader,
  Button,
  Card,
  Select,
  StatusPill,
  cx,
} from '@blanket-run/ui';
import { BACKEND_READY, signOut, type Session } from '../../session.js';
import {
  fetchHubDirectory,
  fetchHubSnapshot,
  type HubSnapshot,
} from './hubClient.js';
import { IntakeTab } from './IntakeTab.js';
import { StockBundlesTab } from './StockBundlesTab.js';
import { OrdersTab } from './OrdersTab.js';
import { ActivityTab } from './ActivityTab.js';

type HubTab = 'INCOMING' | 'STOCK' | 'ORDERS' | 'ACTIVITY';

export default function HubConsole({ session }: { session: Session }) {
  const navigate = useNavigate();
  const [hubId, setHubId] = useState(session.orgId || 'H-DWARKA-12');
  const [tab, setTab] = useState<HubTab>('INCOMING');
  const [snapshot, setSnapshot] = useState<HubSnapshot | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setError(null);
      const directory = await fetchHubDirectory();
      const activeId =
        directory.some((h) => h.hubId === hubId) ? hubId : (directory[0]?.hubId ?? hubId);
      if (activeId !== hubId) setHubId(activeId);
      const next = await fetchHubSnapshot(activeId);
      setSnapshot(next);
    } catch (err) {
      setError((err as Error).message || 'Could not load hub data.');
    }
  }, [hubId]);

  useEffect(() => {
    void load();
  }, [load]);

  const activeHub = snapshot?.hubs.find((h) => h.hubId === hubId);
  const stock = snapshot?.stock ?? [];
  const bundles = snapshot?.bundles ?? [];
  const ledger = snapshot?.ledger ?? [];
  const incoming = snapshot?.incoming ?? [];
  const orders = snapshot?.orders ?? [];

  const jacketsAvailable = stock
    .filter((s) => s.category === 'JACKET')
    .reduce((sum, s) => sum + s.available, 0);
  const blanketsAvailable = stock
    .filter((s) => s.category === 'BLANKET')
    .reduce((sum, s) => sum + s.available, 0);
  const availableBundlesCount = bundles.filter((b) => b.status === 'AVAILABLE').length;

  return (
    <AppShell width="console">
      <div className="flex flex-wrap items-center justify-between gap-gutter-md">
        <BrandHeader subtitle={`Collection Center • ${session.displayName}`} />
        <div className="flex items-center gap-gutter-sm">
          <StatusPill tone={BACKEND_READY ? 'available' : 'amended'}>
            {BACKEND_READY ? 'Live' : 'Fixture mode'}
          </StatusPill>
          <Button
            variant="secondary"
            onClick={() => void signOut().then(() => navigate('/', { replace: true }))}
          >
            Sign out
          </Button>
        </div>
      </div>

      {/* Hub switcher + KPI summary strip (Stitch collection_center_incoming) */}
      <Card className="p-gutter-lg flex flex-col gap-gutter-md">
        <div className="flex flex-wrap items-end justify-between gap-gutter-md">
          <div className="flex-1 min-w-[240px]">
            <Select
              label="Active Collection Center"
              value={hubId}
              onChange={(e) => setHubId(e.target.value)}
              options={(snapshot?.hubs ?? []).map((h) => ({
                value: h.hubId,
                label: `${h.name} (${h.hubId})`,
              }))}
            />
          </div>
          {activeHub && (
            <p className="font-body text-body-sm text-on-surface-muted">
              {activeHub.address} • Open {activeHub.hours ?? '08:00–22:00'}
            </p>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-md">
          <div className="rounded-lg bg-primary-container border border-outline p-gutter-md">
            <p className="font-label text-label-sm text-on-primary-container">Jackets in Stock</p>
            <p className="mt-1 font-display text-display-lg-mobile text-on-surface tabular-nums">
              {jacketsAvailable}
            </p>
          </div>
          <div className="rounded-lg bg-primary-container border border-outline p-gutter-md">
            <p className="font-label text-label-sm text-on-primary-container">Blankets in Stock</p>
            <p className="mt-1 font-display text-display-lg-mobile text-on-surface tabular-nums">
              {blanketsAvailable}
            </p>
          </div>
          <div className="rounded-lg bg-sage-bg border border-outline p-gutter-md">
            <p className="font-label text-label-sm text-sage-text">Available Bundles</p>
            <p className="mt-1 font-display text-display-lg-mobile text-on-surface tabular-nums">
              {availableBundlesCount}
            </p>
          </div>
        </div>
      </Card>

      {/* Primary navigation tabs */}
      <nav aria-label="Hub sections" className="flex flex-wrap gap-gutter-sm">
        {(
          [
            { id: 'INCOMING', label: `Incoming & Intake (${incoming.length})` },
            { id: 'STOCK', label: `Stock & Bundles (${bundles.length})` },
            { id: 'ORDERS', label: `Orders (${orders.length})` },
            { id: 'ACTIVITY', label: `Activity Feed (${ledger.length})` },
          ] as const
        ).map((t) => {
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={cx(
                'px-4 py-2 rounded-full font-label text-label-lg tabular-nums transition-colors duration-state-change ease-state-change',
                active
                  ? 'bg-primary text-on-primary shadow-sm'
                  : 'bg-surface border border-outline text-on-surface-muted hover:text-on-surface',
              )}
            >
              {t.label}
            </button>
          );
        })}
      </nav>

      {error && (
        <Banner tone="error" title="Could not load hub data">
          {error}
        </Banner>
      )}

      {tab === 'INCOMING' && (
        <IntakeTab hubId={hubId} actor={session.displayName} incoming={incoming} onMutated={load} />
      )}
      {tab === 'STOCK' && (
        <StockBundlesTab
          hubId={hubId}
          actor={session.displayName}
          stock={stock}
          bundles={bundles}
          onMutated={load}
        />
      )}
      {tab === 'ORDERS' && <OrdersTab orders={orders} onMutated={load} />}
      {tab === 'ACTIVITY' && <ActivityTab stock={stock} ledger={ledger} />}
    </AppShell>
  );
}
