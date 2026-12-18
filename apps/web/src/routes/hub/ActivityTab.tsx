import { Card, StatusPill } from '@blanket-run/ui';
import { sku as makeSku, type HubStock, type LedgerEvent } from '@blanket-run/domain';

export function ActivityTab({
  stock,
  ledger,
}: {
  stock: HubStock[];
  ledger: LedgerEvent[];
}) {
  // §5 conservation check over loaded hub state
  const intakeSum = new Map<string, number>();
  const deliveredSum = new Map<string, number>();
  for (const evt of ledger) {
    if (!evt.sku) continue;
    if (evt.type === 'INTAKE') {
      intakeSum.set(evt.sku, (intakeSum.get(evt.sku) ?? 0) + (evt.delta ?? 0));
    } else if (evt.type === 'DELIVERED') {
      deliveredSum.set(evt.sku, (deliveredSum.get(evt.sku) ?? 0) + Math.abs(evt.delta ?? 0));
    }
  }

  let driftCount = 0;
  for (const row of stock) {
    const k = makeSku(row.category, row.size);
    const accounted = row.available + row.allocated + row.committed + (deliveredSum.get(k) ?? 0);
    if (accounted !== (intakeSum.get(k) ?? 0)) driftCount += 1;
  }

  return (
    <Card className="p-gutter-lg flex flex-col gap-gutter-md">
      <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
        <div>
          <h2 className="font-headline text-headline-md text-on-surface">Ledger Activity Feed</h2>
          <p className="font-body text-body-sm text-on-surface-muted">
            Append-only stock truth (§3.4) — every state change is recorded here.
          </p>
        </div>
        <StatusPill tone={driftCount === 0 ? 'available' : 'critical'}>
          {driftCount === 0 ? 'Stock invariant OK (drift: 0)' : `Drift detected (${driftCount} SKUs)`}
        </StatusPill>
      </div>

      {ledger.length === 0 ? (
        <p className="font-body text-body-sm text-on-surface-muted">No ledger events for this hub yet.</p>
      ) : (
        <ul className="divide-y divide-outline">
          {ledger.map((evt) => {
            const tone =
              evt.type === 'INTAKE'
                ? 'available'
                : evt.type === 'BUNDLE_CREATED'
                  ? 'neutral'
                  : evt.type === 'BUNDLE_CLAIMED'
                    ? 'claimed'
                    : evt.type === 'DELIVERED'
                      ? 'delivered'
                      : 'amended';

            return (
              <li key={evt.eventId} className="py-3 flex flex-wrap items-center justify-between gap-gutter-sm">
                <div className="flex flex-col gap-1">
                  <div className="flex items-center gap-2">
                    <StatusPill tone={tone}>{evt.type}</StatusPill>
                    {evt.sku && (
                      <span className="font-label text-label-sm text-on-surface">{evt.sku}</span>
                    )}
                    {evt.bundleId && (
                      <span className="font-body text-body-sm text-on-surface-muted">
                        • {evt.bundleId}
                      </span>
                    )}
                  </div>
                  <p className="font-body text-body-sm text-on-surface-muted">
                    {evt.reason ?? 'Stock update'} — by {evt.actor}
                  </p>
                </div>

                <div className="text-right tabular-nums">
                  {evt.delta !== undefined && (
                    <p className="font-title text-title-md text-on-surface">
                      {evt.type === 'INTAKE' ? `+${evt.delta}` : evt.delta} units
                    </p>
                  )}
                  <p className="font-body text-body-sm text-on-surface-muted">
                    {new Date(evt.at).toLocaleString()}
                  </p>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}
