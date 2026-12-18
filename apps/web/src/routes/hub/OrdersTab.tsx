import { useState } from 'react';
import { Button, Card, StatusPill, cx } from '@blanket-run/ui';
import { markOrderHandedOver, type HubOrderItem } from './hubClient.js';

type OrderSubTab = 'ASSIGNED' | 'OUTGOING' | 'PENDING';

export function OrdersTab({
  orders,
  onMutated,
}: {
  orders: HubOrderItem[];
  onMutated: () => Promise<void>;
}) {
  const [subTab, setSubTab] = useState<OrderSubTab>('ASSIGNED');

  const counts: Record<OrderSubTab, number> = {
    ASSIGNED: orders.filter((o) => o.status === 'ASSIGNED').length,
    OUTGOING: orders.filter((o) => o.status === 'OUTGOING').length,
    PENDING: orders.filter((o) => o.status === 'PENDING').length,
  };

  const visible = orders.filter((o) => o.status === subTab);

  return (
    <Card className="p-gutter-lg flex flex-col gap-gutter-md">
      <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
        <div>
          <h2 className="font-headline text-headline-md text-on-surface">Dispatch Orders</h2>
          <p className="font-body text-body-sm text-on-surface-muted">
            Coordinate handoffs at the gate and monitor active deliveries.
          </p>
        </div>

        <div role="tablist" aria-label="Order status" className="flex items-center gap-gutter-sm">
          {(['ASSIGNED', 'OUTGOING', 'PENDING'] as const).map((tab) => {
            const active = subTab === tab;
            const label =
              tab === 'ASSIGNED'
                ? `Assigned (${counts.ASSIGNED})`
                : tab === 'OUTGOING'
                  ? `Outgoing (${counts.OUTGOING})`
                  : `Pending (${counts.PENDING})`;
            return (
              <button
                key={tab}
                role="tab"
                type="button"
                aria-selected={active}
                onClick={() => setSubTab(tab)}
                className={cx(
                  'px-3.5 py-1.5 rounded-full font-label text-label-sm tabular-nums transition-colors duration-state-change',
                  active
                    ? 'bg-primary text-on-primary'
                    : 'bg-surface-muted border border-outline text-on-surface-muted hover:text-on-surface',
                )}
              >
                {label}
              </button>
            );
          })}
        </div>
      </div>

      {visible.length === 0 ? (
        <div className="rounded-lg bg-background border border-outline p-gutter-lg text-center">
          <p className="font-title text-title-md text-on-surface">No {subTab.toLowerCase()} orders</p>
          <p className="mt-1 font-body text-body-sm text-on-surface-muted">
            Orders claimed by volunteers appear here automatically.
          </p>
        </div>
      ) : (
        <ul className="grid grid-cols-1 md:grid-cols-2 gap-gutter-md">
          {visible.map((order) => (
            <li
              key={order.id}
              className="rounded-lg bg-background border border-outline p-gutter-md flex flex-col justify-between gap-gutter-md"
            >
              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between gap-2">
                  <StatusPill
                    tone={
                      order.status === 'ASSIGNED'
                        ? 'claimed'
                        : order.status === 'OUTGOING'
                          ? 'available'
                          : 'amended'
                    }
                  >
                    {order.status === 'ASSIGNED' && order.etaMinutes
                      ? `Arriving in ${order.etaMinutes} mins`
                      : order.status === 'OUTGOING' && order.etaMinutes
                        ? `En route • ${order.etaMinutes} mins left`
                        : 'Waiting for volunteer...'}
                  </StatusPill>
                  {order.bundleCode && (
                    <span className="font-label text-label-sm text-on-primary-container bg-primary-container px-2.5 py-0.5 rounded-full tabular-nums">
                      {order.bundleCode}
                    </span>
                  )}
                </div>

                <div>
                  <p className="font-title text-title-md text-on-surface">
                    {order.volunteerName ? `Volunteer: ${order.volunteerName}` : order.shelterName}
                  </p>
                  <p className="font-body text-body-sm text-on-surface-muted tabular-nums">
                    {order.volunteerName
                      ? `Destination: ${order.shelterName} • ${order.distanceKm.toFixed(1)} km away`
                      : `${order.distanceKm.toFixed(1)} km away • ${order.requestedAgo ?? 'Just now'}`}
                  </p>
                </div>

                <div className="rounded-md bg-surface-muted border border-outline px-3 py-2 font-body text-body-md text-on-surface tabular-nums">
                  {order.status === 'ASSIGNED'
                    ? `Hand over: ${order.summary}`
                    : order.status === 'OUTGOING'
                      ? `Carrying: ${order.summary}`
                      : `Required: ${order.summary}`}
                </div>
              </div>

              {order.status === 'ASSIGNED' && (
                <Button
                  type="button"
                  onClick={() => {
                    markOrderHandedOver(order.id);
                    void onMutated();
                  }}
                  full
                >
                  Mark Handed Over
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
