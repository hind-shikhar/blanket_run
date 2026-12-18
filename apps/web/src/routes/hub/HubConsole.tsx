/**
 * apps/web/src/routes/hub/HubConsole.tsx — OWNER: Kinjal (§9 items 2, 4, 5 + feed).
 *
 * Intake, stock board, bundle builder and activity feed. One screen with four
 * tabs because a hub manager at 6am is doing all four at once, standing up,
 * one-handed, with a queue of donors in front of them.
 *
 * The stock board's warnings are the point of §9 item 4: "you have 310 blankets
 * and 4 jackets — ask donors for jackets". A bar chart that only shows totals
 * tells the manager nothing they cannot see by looking at the floor. What they
 * cannot see is the imbalance against what shelters are actually asking for.
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Button, Card, Select, StatusPill, Banner, cx } from '@blanket-run/ui';
import { CATEGORIES, SIZES, CONDITIONS, type LineItem, type Category, type Size } from '@blanket-run/domain';
import {
  listHubs, listHubStock, listBundles, listLedger, listOpenNeeds,
  createDonationIntake, createBundle,
  type StockView, type BundleView, type LedgerView, type HubView, type RequestView,
} from '../../api.js';
import type { Session } from '../../session.js';

const CITY = 'DELHI_NCR';
const TABS = ['Intake', 'Stock', 'Bundles', 'Activity'] as const;
type Tab = (typeof TABS)[number];

const pretty = (s: string) => s.toLowerCase().replace(/_/g, ' ');
const skuOf = (c: string, s: string) => `${c}#${s}`;

const ago = (iso: string) => {
  const m = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (m < 60) return `${m}m`;
  const h = Math.round(m / 60);
  return h < 24 ? `${h}h` : `${Math.round(h / 24)}d`;
};

// ─── Intake: a keypad, not a form (§9 item 2 — "fast keypad entry") ─────────

function IntakeTab({ hubId, session, onDone }: { hubId: string; session: Session; onDone: () => void }) {
  const [category, setCategory] = useState<Category>('BLANKET');
  const [size, setSize] = useState<Size>('ADULT');
  const [condition, setCondition] = useState<string>('GOOD');
  const [qty, setQty] = useState(0);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const submit = async () => {
    setBusy(true); setErr(null); setMsg(null);
    const res = await createDonationIntake({ hubId, category, size, condition, qty, actor: session.displayName });
    setBusy(false);
    if (res.ok) {
      setMsg(
        condition === 'WORN'
          ? `${qty} × ${pretty(category)} logged to the recycling bucket — not dispatchable.`
          : `${qty} × ${pretty(category)} (${pretty(size)}) added to available stock.`,
      );
      setQty(0);
      onDone();
    } else setErr(res.error.message);
  };

  return (
    <div className="space-y-4">
      {msg && <Banner tone="success" title="Logged">{msg}</Banner>}
      {err && <Banner tone="error" title="Not logged">{err}</Banner>}

      <Card>
        <p className="text-xs font-semibold uppercase tracking-wide text-on-surface-muted">What came in</p>
        <div className="mt-2 flex flex-wrap gap-2">
          {CATEGORIES.map((c) => (
            <button
              key={c}
              onClick={() => setCategory(c)}
              className={cx(
                'rounded-full px-3 py-1.5 text-sm font-medium transition',
                category === c
                  ? 'bg-primary text-on-primary'
                  : 'bg-surface-muted text-on-surface-muted hover:bg-outline',
              )}
            >
              {pretty(c)}
            </button>
          ))}
        </div>

        <div className="mt-3 flex flex-wrap gap-2">
          {SIZES.map((s) => (
            <button
              key={s}
              onClick={() => setSize(s)}
              className={cx(
                'rounded-full px-3 py-1.5 text-sm font-medium transition',
                size === s
                  ? 'bg-secondary text-on-secondary'
                  : 'bg-surface-muted text-on-surface-muted hover:bg-outline',
              )}
            >
              {pretty(s)}
            </button>
          ))}
        </div>

        <div className="mt-3 flex flex-wrap gap-2">
          {CONDITIONS.map((c) => (
            <button
              key={c}
              onClick={() => setCondition(c)}
              className={cx(
                'rounded-full px-3 py-1.5 text-sm font-medium transition',
                condition === c
                  ? c === 'WORN' ? 'bg-error text-on-error' : 'bg-sage text-white'
                  : 'bg-surface-muted text-on-surface-muted hover:bg-outline',
              )}
            >
              {pretty(c)}
            </button>
          ))}
        </div>
        {condition === 'WORN' && (
          <p className="mt-2 text-xs text-error">
            Worn goods are logged but kept out of available stock — they are not dispatchable.
          </p>
        )}
      </Card>

      <Card>
        <p className="text-xs font-semibold uppercase tracking-wide text-on-surface-muted">How many</p>
        <p className="mt-1 text-center text-4xl font-bold tabular-nums text-on-surface">{qty}</p>
        <div className="mt-3 grid grid-cols-3 gap-2">
          {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => (
            <button
              key={n}
              onClick={() => setQty((q) => Number(`${q}${n}`))}
              className="rounded-md bg-surface-muted py-3 text-lg font-semibold text-on-surface hover:bg-outline"
            >
              {n}
            </button>
          ))}
          <button onClick={() => setQty(0)} className="rounded-md bg-surface-muted py-3 text-sm font-semibold text-on-surface-muted hover:bg-outline">Clear</button>
          <button onClick={() => setQty((q) => Number(`${q}0`))} className="rounded-md bg-surface-muted py-3 text-lg font-semibold text-on-surface hover:bg-outline">0</button>
          <button onClick={() => setQty((q) => Math.floor(q / 10))} className="rounded-md bg-surface-muted py-3 text-sm font-semibold text-on-surface-muted hover:bg-outline">←</button>
        </div>
        <div className="mt-3 flex gap-2">
          {[10, 25, 50, 100].map((n) => (
            <button key={n} onClick={() => setQty(n)} className="flex-1 rounded-md border border-outline-strong py-2 text-sm text-on-surface-muted hover:bg-surface-muted">
              {n}
            </button>
          ))}
        </div>
        <div className="mt-4">
          <Button full loading={busy} disabled={qty <= 0} onClick={() => void submit()}>
            Log {qty} × {pretty(category)}
          </Button>
        </div>
      </Card>
    </div>
  );
}

// ─── Stock board: imbalance against real demand (§9 item 4) ─────────────────

function StockTab({ stock, needs }: { stock: StockView[]; needs: RequestView[] }) {
  const demand = useMemo(() => {
    const m = new Map<string, number>();
    for (const n of needs) {
      const outstanding = Math.max(0, n.requestedQty - n.committedQty - n.deliveredQty);
      if (outstanding === 0) continue;
      const total = n.items.reduce((s, i) => s + i.qty, 0) || 1;
      for (const i of n.items) {
        const share = Math.round((i.qty / total) * outstanding);
        m.set(skuOf(i.category, i.size), (m.get(skuOf(i.category, i.size)) ?? 0) + share);
      }
    }
    return m;
  }, [needs]);

  const max = Math.max(1, ...stock.map((s) => s.available + s.allocated + s.committed));
  const sorted = [...stock].sort((a, b) => {
    const da = (demand.get(skuOf(a.category, a.size)) ?? 0) - a.available;
    const db = (demand.get(skuOf(b.category, b.size)) ?? 0) - b.available;
    return db - da;
  });

  const shortages = sorted.filter((s) => (demand.get(skuOf(s.category, s.size)) ?? 0) > s.available);
  const surplus = sorted.filter((s) => s.available > 150 && (demand.get(skuOf(s.category, s.size)) ?? 0) === 0);

  return (
    <div className="space-y-4">
      {shortages.length > 0 && (
        <Banner tone="warn" title="Ask donors for these">
          {shortages
            .map((s) => `${pretty(s.category)} (${pretty(s.size)}) — ${demand.get(skuOf(s.category, s.size))} needed, ${s.available} on hand`)
            .join(' · ')}
        </Banner>
      )}
      {surplus.length > 0 && (
        <Banner tone="info" title="More than anyone is asking for">
          {surplus.map((s) => `${s.available} × ${pretty(s.category)} (${pretty(s.size)})`).join(' · ')}
          {' — nobody has an open need for these. Offer them to another hub.'}
        </Banner>
      )}

      <Card>
        <ul className="space-y-3">
          {sorted.map((s) => {
            const total = s.available + s.allocated + s.committed;
            const want = demand.get(skuOf(s.category, s.size)) ?? 0;
            const shortBy = want - s.available;
            return (
              <li key={`${s.category}#${s.size}`}>
                <div className="flex items-baseline justify-between text-sm">
                  <span className="text-on-surface">
                    {pretty(s.category)} <span className="text-on-surface-muted">({pretty(s.size)})</span>
                  </span>
                  <span className="tabular-nums text-on-surface-muted">
                    <span className="font-semibold text-on-surface">{s.available}</span> loose
                    {s.allocated > 0 && ` · ${s.allocated} bundled`}
                    {s.committed > 0 && ` · ${s.committed} in transit`}
                  </span>
                </div>
                <div className="mt-1 flex h-2 overflow-hidden rounded-full bg-surface-muted">
                  <div className="bg-sage" style={{ width: `${(s.available / max) * 100}%` }} />
                  <div className="bg-secondary" style={{ width: `${(s.allocated / max) * 100}%` }} />
                  <div className="bg-primary" style={{ width: `${(s.committed / max) * 100}%` }} />
                </div>
                {shortBy > 0 && (
                  <p className="mt-1 text-xs text-error">Short by {shortBy} against open needs</p>
                )}
                {total === 0 && <p className="mt-1 text-xs text-on-surface-muted">Out of stock</p>}
              </li>
            );
          })}
        </ul>
        <p className="mt-4 flex gap-4 text-[11px] text-on-surface-muted">
          <span><span className="mr-1 inline-block h-2 w-2 rounded-full bg-sage" />loose</span>
          <span><span className="mr-1 inline-block h-2 w-2 rounded-full bg-secondary" />in a bundle</span>
          <span><span className="mr-1 inline-block h-2 w-2 rounded-full bg-primary" />in transit</span>
        </p>
      </Card>
    </div>
  );
}

// ─── Bundle builder (§9 item 5) ────────────────────────────────────────────

function BundlesTab({
  hubId, stock, bundles, session, onDone,
}: {
  hubId: string; stock: StockView[]; bundles: BundleView[]; session: Session; onDone: () => void;
}) {
  const [lines, setLines] = useState<Record<string, number>>({});
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [cap, setCap] = useState<{ sku: string; available: number } | null>(null);

  const chosen = Object.entries(lines).filter(([, q]) => q > 0);
  const totalQty = chosen.reduce((s, [, q]) => s + q, 0);

  const submit = async () => {
    setBusy(true); setErr(null); setMsg(null); setCap(null);
    const items: LineItem[] = chosen.map(([k, qty]) => {
      const [category, size] = k.split('#') as [Category, Size];
      return { category, size, qty };
    });
    const res = await createBundle({ hubId, items, actor: session.displayName });
    setBusy(false);
    if (res.ok) {
      setMsg(`Bundle ${res.data.bundleId} created — ${res.data.totalQty} units. Write the code on the bag.`);
      setLines({});
      onDone();
    } else {
      setErr(res.error.message);
      // §W2 failure path: offer to cap rather than just refusing.
      const ctx = res.error.context as { sku?: string; availableQty?: number } | null;
      if (res.error.code === 'INSUFFICIENT_STOCK' && ctx?.sku) {
        setCap({ sku: ctx.sku, available: ctx.availableQty ?? 0 });
      }
    }
  };

  return (
    <div className="space-y-4">
      {msg && <Banner tone="success" title="Bundle ready">{msg}</Banner>}
      {err && (
        <Banner tone="error" title="Could not build that bundle">
          {err}
          {cap && (
            <div className="mt-2">
              <Button
                variant="secondary"
                onClick={() => { setLines((p) => ({ ...p, [cap.sku]: cap.available })); setErr(null); setCap(null); }}
              >
                Cap it at {cap.available}
              </Button>
            </div>
          )}
        </Banner>
      )}

      <Card>
        <h3 className="font-semibold text-on-surface">Build a bundle</h3>
        <p className="mt-1 text-xs text-on-surface-muted">
          Goods stay at the hub — bundling only marks them as spoken for.
        </p>
        <ul className="mt-3 space-y-2">
          {stock.filter((s) => s.available > 0).map((s) => {
            const k = skuOf(s.category, s.size);
            return (
              <li key={k} className="flex items-center justify-between gap-3">
                <span className="text-sm text-on-surface">
                  {pretty(s.category)} <span className="text-on-surface-muted">({pretty(s.size)})</span>
                  <span className="ml-2 text-xs text-on-surface-muted">{s.available} loose</span>
                </span>
                <input
                  type="number" min={0} max={s.available}
                  value={lines[k] ?? 0}
                  onChange={(e) => setLines((p) => ({ ...p, [k]: Math.max(0, Math.min(s.available, Number(e.target.value) || 0)) }))}
                  className="w-20 rounded-md border border-outline-strong px-2 py-1 text-right text-sm"
                  aria-label={`Quantity of ${pretty(s.category)} ${pretty(s.size)}`}
                />
              </li>
            );
          })}
        </ul>
        <div className="mt-4">
          <Button full loading={busy} disabled={totalQty === 0} onClick={() => void submit()}>
            Create bundle of {totalQty} unit{totalQty === 1 ? '' : 's'}
          </Button>
        </div>
      </Card>

      <Card>
        <h3 className="font-semibold text-on-surface">This hub&rsquo;s bundles</h3>
        {bundles.length === 0 ? (
          <p className="mt-2 text-sm text-on-surface-muted">None yet.</p>
        ) : (
          <ul className="mt-3 space-y-2">
            {bundles.map((b) => (
              <li key={b.bundleId} className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-on-surface">{b.bundleId}</p>
                  <p className="truncate text-xs text-on-surface-muted">
                    {b.items.map((i) => `${i.qty} × ${pretty(i.category)}`).join(', ')}
                    {b.claimedByName ? ` · ${b.claimedByName}` : ''}
                  </p>
                </div>
                <StatusPill tone={b.status === 'AVAILABLE' ? 'available' : b.status === 'CLAIMED' ? 'claimed' : 'delivered'}>
                  {pretty(b.status)}
                </StatusPill>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}

// ─── Activity feed — the ledger, rendered (§3.4) ────────────────────────────

const FEED_TONE: Record<string, string> = {
  INTAKE: 'text-sage-text', INTAKE_RECYCLE: 'text-on-surface-muted',
  BUNDLE_CREATED: 'text-info-text', CLAIMED: 'text-primary',
  DELIVERED: 'text-sage-text', VARIANCE: 'text-reroute-text',
};

function ActivityTab({ feed }: { feed: LedgerView[] }) {
  return (
    <Card>
      <h3 className="font-semibold text-on-surface">Activity</h3>
      <p className="mt-1 text-xs text-on-surface-muted">
        Every stock movement, append-only. This is the record; the counters are a cache of it.
      </p>
      {feed.length === 0 ? (
        <p className="mt-3 text-sm text-on-surface-muted">Nothing logged yet.</p>
      ) : (
        <ul className="mt-3 space-y-2.5">
          {feed.map((e) => (
            <li key={e.eventId} className="flex items-baseline gap-3 text-sm">
              <span className="w-10 shrink-0 text-right text-xs tabular-nums text-on-surface-muted">{ago(e.at)}</span>
              <span className={cx('shrink-0 text-xs font-semibold uppercase', FEED_TONE[e.type] ?? 'text-on-surface-muted')}>
                {pretty(e.type)}
              </span>
              <span className="min-w-0 text-on-surface-muted">
                {e.sku ? <span className="text-on-surface">{pretty(e.sku.replace('#', ' '))}</span> : null}
                {typeof e.delta === 'number' ? ` ${e.delta > 0 ? '+' : ''}${e.delta}` : ''}
                {e.reason ? ` · ${e.reason}` : ''}
                {e.actor ? ` · ${e.actor}` : ''}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

// ─── Shell ─────────────────────────────────────────────────────────────────

export function HubConsole({ session }: { session: Session }) {
  const [tab, setTab] = useState<Tab>('Intake');
  const [hubs, setHubs] = useState<HubView[]>([]);
  const [hubId, setHubId] = useState<string>(session.orgId);
  const [stock, setStock] = useState<StockView[]>([]);
  const [bundles, setBundles] = useState<BundleView[]>([]);
  const [feed, setFeed] = useState<LedgerView[]>([]);
  const [needs, setNeeds] = useState<RequestView[]>([]);

  useEffect(() => {
    void (async () => {
      const hs = await listHubs(CITY);
      setHubs(hs);
      if (!hs.some((h) => h.hubId === hubId) && hs[0]) setHubId(hs[0].hubId);
    })();
    // hubId is intentionally not a dependency: this picks a default once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const refresh = useCallback(async () => {
    if (!hubId) return;
    const [s, b, l, n] = await Promise.all([
      listHubStock(hubId), listBundles(hubId), listLedger(hubId), listOpenNeeds(CITY),
    ]);
    setStock(s); setBundles(b); setFeed(l); setNeeds(n);
  }, [hubId]);

  useEffect(() => { void refresh(); }, [refresh]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-[14rem]">
          <Select
            label="Hub"
            value={hubId}
            onChange={(e) => setHubId(e.target.value)}
            options={hubs.map((h) => ({ value: h.hubId, label: h.name }))}
          />
        </div>
        <nav className="flex gap-1 rounded-lg bg-surface-muted p-1">
          {TABS.map((t) => (
            <button
              key={t}
              onClick={() => setTab(t)}
              className={cx(
                'rounded-md px-3 py-1.5 text-sm font-medium transition',
                tab === t ? 'bg-surface text-on-surface shadow-sm' : 'text-on-surface-muted hover:text-on-surface',
              )}
            >
              {t}
            </button>
          ))}
        </nav>
      </div>

      {tab === 'Intake' && <IntakeTab hubId={hubId} session={session} onDone={refresh} />}
      {tab === 'Stock' && <StockTab stock={stock} needs={needs} />}
      {tab === 'Bundles' && <BundlesTab hubId={hubId} stock={stock} bundles={bundles} session={session} onDone={refresh} />}
      {tab === 'Activity' && <ActivityTab feed={feed} />}
    </div>
  );
}
