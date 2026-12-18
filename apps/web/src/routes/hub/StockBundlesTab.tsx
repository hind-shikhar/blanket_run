import { useState, type FormEvent } from 'react';
import { Banner, Button, Card, StatusPill, cx } from '@blanket-run/ui';
import {
  sku as makeSku,
  type Bundle,
  type Category,
  type HubStock,
  type LineItem,
  type Size,
} from '@blanket-run/domain';
import { submitCreateBundle } from './hubClient.js';

const CATEGORY_LABELS: Record<Category, string> = {
  BLANKET: 'Blankets',
  JACKET: 'Jackets',
  SLEEPING_BAG: 'Sleeping Bags',
  WARM_WEAR: 'Warm Wear',
};

const LOW_STOCK_THRESHOLD = 10;
const OVER_STOCK_THRESHOLD = 200;

export function StockBundlesTab({
  hubId,
  actor,
  stock,
  bundles,
  onMutated,
}: {
  hubId: string;
  actor: string;
  stock: HubStock[];
  bundles: Bundle[];
  onMutated: () => Promise<void>;
}) {
  const [draftQty, setDraftQty] = useState<Record<string, number>>({});
  const [busy, setBusy] = useState(false);
  const [createdBanner, setCreatedBanner] = useState<Bundle | null>(null);
  const [insufficientError, setInsufficientError] = useState<{
    message: string;
    sku?: string;
    availableQty?: number;
  } | null>(null);

  const selectedLines: LineItem[] = stock
    .map((row) => ({
      category: row.category,
      size: row.size,
      qty: draftQty[makeSku(row.category, row.size)] ?? 0,
    }))
    .filter((item) => item.qty > 0);

  const totalSelected = selectedLines.reduce((sum, i) => sum + i.qty, 0);

  const setSkuQty = (category: Category, size: Size, qty: number) => {
    const key = makeSku(category, size);
    const safeQty = Number.isFinite(qty) ? Math.max(0, Math.floor(qty)) : 0;
    setDraftQty((prev) => ({ ...prev, [key]: safeQty }));
    setInsufficientError(null);
  };

  async function onCreateBundle(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setCreatedBanner(null);
    setInsufficientError(null);

    try {
      const res = await submitCreateBundle({
        hubId,
        items: selectedLines,
        actor,
      });
      if (!res.ok) {
        const ctx = res.error?.context as { sku?: string; availableQty?: number } | undefined;
        setInsufficientError({
          message: res.error?.message ?? 'Insufficient stock to pack this bundle.',
          sku: ctx?.sku,
          availableQty: ctx?.availableQty,
        });
        return;
      }

      setCreatedBanner(res.data ?? null);
      setDraftQty({});
      await onMutated();
    } finally {
      setBusy(false);
    }
  }

  const skewedWarning = stock.some((s) => s.available <= LOW_STOCK_THRESHOLD)
    && stock.some((s) => s.available >= OVER_STOCK_THRESHOLD);

  const maxRowTotal = Math.max(
    1,
    ...stock.map((s) => s.available + s.allocated + s.committed),
  );

  return (
    <div className="flex flex-col gap-gutter-lg">
      {skewedWarning && (
        <Banner tone="warn" title="Imbalanced stock alert">
          You have surplus stock in one category and critically low stock (&le; {LOW_STOCK_THRESHOLD})
          in another — ask donors to prioritize the low-stock items below.
        </Banner>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-gutter-lg items-start">
        {/* Stock Board */}
        <Card className="p-gutter-lg flex flex-col gap-gutter-md">
          <div className="flex items-center justify-between gap-gutter-sm">
            <div>
              <h2 className="font-headline text-headline-md text-on-surface">Stock Board</h2>
              <p className="font-body text-body-sm text-on-surface-muted">
                Loose (available) vs packed (allocated) vs in transit (committed).
              </p>
            </div>
            <StatusPill tone="neutral">{stock.length} SKUs</StatusPill>
          </div>

          {stock.length === 0 ? (
            <p className="font-body text-body-sm text-on-surface-muted">
              No stock rows at this hub yet. Log a donation on the Incoming tab first.
            </p>
          ) : (
            <ul className="flex flex-col gap-gutter-md">
              {stock.map((row) => {
                const rowSku = makeSku(row.category, row.size);
                const total = row.available + row.allocated + row.committed;
                const pctAvail = Math.round((row.available / maxRowTotal) * 100);
                const pctAlloc = Math.round((row.allocated / maxRowTotal) * 100);
                const pctComm = Math.round((row.committed / maxRowTotal) * 100);
                const isLow = row.available <= LOW_STOCK_THRESHOLD;
                const isHigh = row.available >= OVER_STOCK_THRESHOLD;

                return (
                  <li key={rowSku} className="rounded-lg bg-background border border-outline p-gutter-md flex flex-col gap-2">
                    <div className="flex items-center justify-between gap-gutter-sm">
                      <span className="font-title text-title-md text-on-surface">
                        {CATEGORY_LABELS[row.category]} • {row.size}
                      </span>
                      {isLow ? (
                        <StatusPill tone="critical">Low stock ({row.available})</StatusPill>
                      ) : isHigh ? (
                        <StatusPill tone="amended">Over-stock ({row.available})</StatusPill>
                      ) : (
                        <StatusPill tone="available">{row.available} loose</StatusPill>
                      )}
                    </div>

                    {/* Stacked progress bar */}
                    <div className="h-2.5 w-full rounded-full bg-outline overflow-hidden flex">
                      <div className="bg-sage h-full" style={{ width: `${pctAvail}%` }} />
                      <div className="bg-primary h-full" style={{ width: `${pctAlloc}%` }} />
                      <div className="bg-secondary h-full" style={{ width: `${pctComm}%` }} />
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 font-body text-body-sm text-on-surface-muted tabular-nums">
                      <span>Available: <strong className="text-on-surface">{row.available}</strong></span>
                      <span>Allocated: <strong className="text-on-surface">{row.allocated}</strong></span>
                      <span>Committed: <strong className="text-on-surface">{row.committed}</strong></span>
                      <span>Total: <strong className="text-on-surface">{total}</strong></span>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>

        {/* Bundle Builder (W2) */}
        <Card className="p-gutter-lg flex flex-col gap-gutter-md">
          <div className="flex items-center justify-between gap-gutter-sm">
            <div>
              <h2 className="font-headline text-headline-md text-on-surface">Bundle Builder</h2>
              <p className="font-body text-body-sm text-on-surface-muted">
                Pack loose stock into a pickup-ready bundle with a short verification code.
              </p>
            </div>
            <StatusPill tone="available">W2</StatusPill>
          </div>

          <form onSubmit={onCreateBundle} className="flex flex-col gap-gutter-md">
            <ul className="flex flex-col gap-gutter-sm">
              {stock.map((row) => {
                const k = makeSku(row.category, row.size);
                const qty = draftQty[k] ?? 0;
                return (
                  <li
                    key={k}
                    className="rounded-lg bg-background border border-outline px-3 py-2.5 flex items-center justify-between gap-gutter-sm"
                  >
                    <div>
                      <p className="font-title text-title-md text-on-surface">
                        {CATEGORY_LABELS[row.category]} ({row.size})
                      </p>
                      <p className="font-body text-body-sm text-on-surface-muted tabular-nums">
                        {row.available} available to pack
                      </p>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        aria-label={`Decrease ${k}`}
                        onClick={() => setSkuQty(row.category, row.size, qty - 5)}
                        className="w-8 h-8 rounded-full border border-outline-strong bg-surface font-label text-label-lg text-on-surface hover:bg-surface-muted"
                      >
                        −
                      </button>
                      <input
                        type="number"
                        min={0}
                        aria-label={`Quantity for ${k}`}
                        value={qty}
                        onChange={(e) =>
                          setSkuQty(row.category, row.size, Number.parseInt(e.target.value || '0', 10))
                        }
                        className="w-16 px-2 py-1 text-center rounded-md border border-outline bg-surface font-label text-label-lg text-on-surface tabular-nums"
                      />
                      <button
                        type="button"
                        aria-label={`Increase ${k}`}
                        onClick={() => setSkuQty(row.category, row.size, qty + 5)}
                        className="w-8 h-8 rounded-full border border-outline-strong bg-surface font-label text-label-lg text-on-surface hover:bg-surface-muted"
                      >
                        +
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>

            {insufficientError && (
              <Banner tone="error" title="Insufficient stock">
                <p>{insufficientError.message}</p>
                {insufficientError.sku && insufficientError.availableQty !== undefined && (
                  <button
                    type="button"
                    onClick={() => {
                      const [cat, sz] = insufficientError.sku!.split('#') as [Category, Size];
                      setSkuQty(cat, sz, insufficientError.availableQty!);
                    }}
                    className="mt-2 inline-flex px-3 py-1 rounded-full bg-surface border border-outline-strong font-label text-label-sm text-on-surface hover:bg-surface-muted"
                  >
                    Cap {insufficientError.sku} to {insufficientError.availableQty}
                  </button>
                )}
              </Banner>
            )}

            {createdBanner && (
              <Banner tone="success" title={`Bundle ${createdBanner.code} ready for pickup`}>
                Packed {createdBanner.totalQty} units and published to the volunteer board.
              </Banner>
            )}

            <Button type="submit" loading={busy} disabled={totalSelected === 0} full>
              Create Bundle ({totalSelected} units)
            </Button>
          </form>
        </Card>
      </div>

      {/* Bundles list */}
      <Card className="p-gutter-lg flex flex-col gap-gutter-md">
        <div className="flex items-center justify-between gap-gutter-sm">
          <h2 className="font-headline text-headline-md text-on-surface">Hub Bundles</h2>
          <span className="font-label text-label-sm text-on-surface-muted tabular-nums">
            {bundles.length} total
          </span>
        </div>

        {bundles.length === 0 ? (
          <p className="font-body text-body-sm text-on-surface-muted">
            No bundles packed at this hub yet.
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-gutter-md">
            {bundles.map((b) => {
              const tone =
                b.status === 'AVAILABLE'
                  ? 'available'
                  : b.status === 'CLAIMED'
                    ? 'claimed'
                    : b.status === 'DELIVERED'
                      ? 'delivered'
                      : 'neutral';
              return (
                <div
                  key={b.bundleId}
                  className={cx(
                    'rounded-lg border p-gutter-md flex flex-col gap-2',
                    'bg-background border-outline',
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-headline text-headline-md text-on-surface tabular-nums">
                      {b.code}
                    </span>
                    <StatusPill tone={tone}>{b.status}</StatusPill>
                  </div>
                  <p className="font-body text-body-md text-on-surface tabular-nums">
                    {b.items.map((i) => `${i.qty} ${CATEGORY_LABELS[i.category]} (${i.size})`).join(' • ')}
                  </p>
                  <p className="font-body text-body-sm text-on-surface-muted tabular-nums">
                    {b.totalQty} units {b.claimedByName ? `• Claimed by ${b.claimedByName}` : ''}
                  </p>
                </div>
              );
            })}
          </div>
        )}
      </Card>
    </div>
  );
}
