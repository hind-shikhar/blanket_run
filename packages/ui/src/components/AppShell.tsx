/**
 * The app shell. OWNER: Aaryaa.
 *
 * The Stitch export is mobile-only (max-w-[390px]). That is right for the
 * volunteer PWA and wrong for the hub and shelter consoles, which are used on a
 * laptop at a desk — see docs/STITCH_NOTES.md, finding 6. So the shell takes a
 * `width` and the volunteer routes opt into the phone frame.
 */
import type { ReactNode } from 'react';
import { cx } from './primitives.js';

export function AppShell({
  width = 'phone',
  children,
  footer,
}: {
  width?: 'phone' | 'console';
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <div className="min-h-screen w-full bg-background text-on-background font-body antialiased">
      <div
        className={cx(
          'mx-auto flex min-h-screen flex-col justify-between gap-gutter-lg px-page-margin py-gutter-lg',
          width === 'phone' ? 'max-w-[390px]' : 'max-w-5xl',
        )}
      >
        <div className="flex flex-col gap-gutter-lg">{children}</div>
        {footer && <footer className="text-center">{footer}</footer>}
      </div>
    </div>
  );
}

export function BrandHeader({ subtitle = 'Fast winter relief, delivered.' }: { subtitle?: string }) {
  return (
    <header className="flex items-center justify-center gap-gutter-sm pt-1 min-w-0">
      <div className="w-9 h-9 rounded-md bg-primary-container border border-outline flex items-center justify-center shadow-sm">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path
            d="M12 2L4 5.5V11.5C4 16.5 7.4 21.1 12 22.5C16.6 21.1 20 16.5 20 11.5V5.5L12 2Z"
            stroke="#EA7B24"
            strokeWidth="2"
            strokeLinejoin="round"
            fill="#F7EBDF"
          />
          <path
            d="M9 12.5C9 10.8 10.3 9.5 12 9.5C13.7 9.5 15 10.8 15 12.5C15 14.2 13.7 15.5 12 15.5C10.3 15.5 9 14.2 9 12.5Z"
            fill="#EA7B24"
          />
        </svg>
      </div>
      {/* min-w-0 + truncate: a console subtitle carries a name or an email,
          and at 390px an email was wrapping mid-address under the wordmark. */}
      <div className="flex flex-col min-w-0">
        <h1 className="font-headline text-headline-md text-on-surface">Blanket Run</h1>
        <p className="font-body text-body-sm text-on-surface-muted truncate" title={subtitle}>{subtitle}</p>
      </div>
    </header>
  );
}
