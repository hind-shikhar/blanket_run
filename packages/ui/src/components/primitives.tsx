/**
 * packages/ui/components/primitives.tsx — OWNER: Aaryaa (§9 item 1: "ui v0 —
 * tokens, Button, Card, StatusPill, Input, plus the app shell. Five components
 * and a layout, nothing more; three people build on it.").
 *
 * Scaffolded by Shikhar on 18 Dec from the Stitch export, because the auth /
 * role entry screen (§9 item 4) could not be built without it. Every class here
 * is a token class from packages/ui/tailwind-preset.js — no raw hex, no
 * arbitrary spacing. Aaryaa owns all further change.
 */
import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode, SelectHTMLAttributes } from 'react';

type ClassPart = string | false | null | undefined;
const cx = (...parts: ClassPart[]) => parts.filter(Boolean).join(' ');

// ─── Button ─────────────────────────────────────────────────────────────────

type ButtonVariant = 'primary' | 'secondary' | 'ghost';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  loading?: boolean;
  full?: boolean;
}

const BUTTON_VARIANTS: Record<ButtonVariant, string> = {
  primary: 'bg-primary text-on-primary shadow-sm hover:opacity-95',
  secondary: 'bg-surface text-on-surface border border-outline-strong hover:bg-surface-muted',
  ghost: 'bg-transparent text-on-surface-muted hover:text-on-surface',
};

export function Button({ variant = 'primary', loading, full, className, children, disabled, ...rest }: ButtonProps) {
  return (
    <button
      {...rest}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={cx(
        'inline-flex items-center justify-center gap-2 px-5 py-3.5 rounded-full font-label text-label-lg',
        'transition-transform duration-state-change ease-state-change active:scale-[0.99]',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2',
        'disabled:opacity-60 disabled:cursor-not-allowed disabled:active:scale-100',
        BUTTON_VARIANTS[variant],
        full && 'w-full',
        className,
      )}
    >
      {loading && <Spinner />}
      {children}
    </button>
  );
}

function Spinner() {
  return (
    <span
      aria-hidden="true"
      className="w-4 h-4 rounded-full border-2 border-current border-r-transparent animate-spin"
    />
  );
}

// ─── Card ───────────────────────────────────────────────────────────────────

export function Card({ className, children, as: As = 'div' }: { className?: string; children: ReactNode; as?: 'div' | 'main' | 'section' | 'li' }) {
  return (
    <As className={cx('bg-surface border border-outline rounded-xl shadow-sm', className)}>{children}</As>
  );
}

// ─── Input ──────────────────────────────────────────────────────────────────

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
  hint?: string;
  error?: string;
  trailing?: ReactNode;
}

const FIELD = [
  'w-full px-3.5 py-2.5 rounded-md bg-background border text-body-md text-on-surface',
  'placeholder:text-on-surface-muted focus:ring-1 focus:outline-none',
].join(' ');

export function Input({ label, hint, error, trailing, className, id, ...rest }: InputProps) {
  const fieldId = id ?? rest.name ?? label.toLowerCase().replace(/\s+/g, '-');
  const describedBy = error ? `${fieldId}-error` : hint ? `${fieldId}-hint` : undefined;

  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={fieldId} className="font-label text-label-sm text-on-surface">
        {label}
      </label>
      <div className="relative flex items-center">
        <input
          {...rest}
          id={fieldId}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          className={cx(
            FIELD,
            trailing ? 'pr-10' : null,
            error
              ? 'border-error focus:border-error focus:ring-error'
              : 'border-outline focus:border-primary focus:ring-primary',
            className,
          )}
        />
        {trailing && <span className="absolute right-3 flex items-center">{trailing}</span>}
      </div>
      {error ? (
        <p id={`${fieldId}-error`} className="font-body text-body-sm text-error">
          {error}
        </p>
      ) : hint ? (
        <p id={`${fieldId}-hint`} className="font-body text-body-sm text-on-surface-muted">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

export interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  label: string;
  options: ReadonlyArray<{ value: string; label: string }>;
}

export function Select({ label, options, id, className, ...rest }: SelectProps) {
  const fieldId = id ?? rest.name ?? label.toLowerCase().replace(/\s+/g, '-');
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={fieldId} className="font-label text-label-sm text-on-surface">
        {label}
      </label>
      <select
        {...rest}
        id={fieldId}
        className={cx(FIELD, 'border-outline focus:border-primary focus:ring-primary', className)}
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </div>
  );
}

// ─── StatusPill ─────────────────────────────────────────────────────────────

export type PillTone = 'available' | 'claimed' | 'delivered' | 'critical' | 'neutral' | 'amended';

const PILL_TONES: Record<PillTone, string> = {
  available: 'bg-sage-bg text-sage-text border-sage-bg',
  claimed: 'bg-info-bg text-info-text border-info-bg',
  delivered: 'bg-surface-muted text-on-primary-container border-outline',
  critical: 'bg-error-bg text-error border-error-border',
  amended: 'bg-reroute-bg text-reroute-text border-reroute-border',
  neutral: 'bg-background text-on-surface-muted border-outline',
};

export function StatusPill({ tone = 'neutral', children }: { tone?: PillTone; children: ReactNode }) {
  return (
    <span
      className={cx(
        'inline-flex items-center gap-1 px-2.5 py-1 rounded-full border font-label text-label-sm',
        PILL_TONES[tone],
      )}
    >
      {children}
    </span>
  );
}

// ─── Banner — the recovery surface every error code needs (§6, §13.2) ───────

export function Banner({ tone = 'info', title, children }: { tone?: 'info' | 'error' | 'warn' | 'success'; title: string; children?: ReactNode }) {
  const tones = {
    info: 'bg-info-bg text-info-text border-info-bg',
    error: 'bg-error-bg text-error border-error-border',
    warn: 'bg-reroute-bg text-reroute-text border-reroute-border',
    success: 'bg-sage-bg text-sage-text border-sage-bg',
  } as const;
  return (
    <div role={tone === 'error' ? 'alert' : 'status'} className={cx('rounded-lg border p-gutter-md', tones[tone])}>
      <p className="font-label text-label-lg">{title}</p>
      {children && <div className="mt-1 font-body text-body-sm">{children}</div>}
    </div>
  );
}

export { cx };

// ─── Icon ───────────────────────────────────────────────────────────────────

/**
 * Material Symbols Outlined, as the Stitch export uses them. The ligature name
 * IS the child text, so the font must be loaded or the word renders literally —
 * see the comment in apps/web/index.html.
 *
 * `aria-hidden` by default: an icon beside a label is decoration, and a screen
 * reader announcing "location_on Location" is worse than silence. Pass a
 * `label` only when the icon is the whole control.
 */
export function Icon({
  name, size = 18, className, label,
}: { name: string; size?: 16 | 18 | 20 | 24; className?: string; label?: string }) {
  const px = { 16: 'text-[16px]', 18: 'text-[18px]', 20: 'text-[20px]', 24: 'text-[24px]' }[size];
  return (
    <span
      className={cx('material-symbols-outlined leading-none select-none', px, className)}
      aria-hidden={label ? undefined : 'true'}
      aria-label={label}
      role={label ? 'img' : undefined}
    >
      {name}
    </span>
  );
}

// ─── Tabs ───────────────────────────────────────────────────────────────────

/**
 * The pill tablist from the Stitch export's Sign In / Sign Up toggle, lifted
 * verbatim: a rounded-full track on `background` with a one-pixel outline, and
 * the active tab filled with `primary`. Three screens needed tabs tonight and
 * each had invented its own; this is the one the design actually specifies.
 */
export function Tabs<T extends string>({
  tabs, value, onChange, label,
}: {
  tabs: ReadonlyArray<readonly [T, string]>;
  value: T;
  onChange: (next: T) => void;
  label: string;
}) {
  return (
    <div
      role="tablist"
      aria-label={label}
      className="grid p-1 rounded-full bg-background border border-outline"
      style={{ gridTemplateColumns: `repeat(${tabs.length}, minmax(0, 1fr))` }}
    >
      {tabs.map(([k, text]) => {
        const active = k === value;
        return (
          <button
            key={k}
            role="tab"
            type="button"
            aria-selected={active}
            tabIndex={active ? 0 : -1}
            onClick={() => onChange(k)}
            className={cx(
              'py-2 px-3 rounded-full font-label text-label-lg',
              'transition-colors duration-state-change ease-state-change',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary',
              active
                ? 'bg-primary text-on-primary'
                : 'bg-transparent text-on-surface-muted hover:text-on-surface',
            )}
          >
            {text}
          </button>
        );
      })}
    </div>
  );
}

// ─── QtyInput ───────────────────────────────────────────────────────────────

/**
 * A bare number field styled like every other Stitch input. Used wherever a
 * quantity is typed — bundle lines, delivered amounts, request lines — which is
 * on three screens owned by three people, so it belongs here rather than being
 * re-styled three ways.
 */
export function QtyInput({
  value, onChange, max, label, className,
}: { value: number; onChange: (n: number) => void; max?: number; label: string; className?: string }) {
  return (
    <input
      type="number"
      inputMode="numeric"
      min={0}
      max={max}
      value={value}
      aria-label={label}
      onChange={(e) => {
        const n = Math.max(0, Number(e.target.value) || 0);
        onChange(max === undefined ? n : Math.min(max, n));
      }}
      className={cx(
        'w-20 px-3 py-2 rounded-md bg-background border border-outline text-right',
        'font-body text-body-md text-on-surface tabular-nums',
        'focus:border-primary focus:ring-1 focus:ring-primary focus:outline-none',
        className,
      )}
    />
  );
}

// ─── Chip ───────────────────────────────────────────────────────────────────

/**
 * The role-card selection state from the Stitch export, reduced to a chip: the
 * selected one is `primary-container` with a 2px `primary` border, the rest are
 * plain surface. Used for category / size / condition pickers on intake.
 */
export function Chip({
  selected, onClick, children, tone = 'primary',
}: {
  selected: boolean;
  onClick: () => void;
  children: ReactNode;
  tone?: 'primary' | 'secondary' | 'danger';
}) {
  const on = {
    primary: 'bg-primary-container border-2 border-primary text-on-primary-container',
    secondary: 'bg-secondary-container border-2 border-secondary text-on-secondary-container',
    danger: 'bg-error-bg border-2 border-error text-error',
  }[tone];
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      className={cx(
        'px-gutter-md py-gutter-sm rounded-full font-label text-label-sm',
        'transition-colors duration-state-change ease-state-change',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary',
        selected ? on : 'bg-surface border border-outline text-on-surface-muted hover:border-outline-strong',
      )}
    >
      {children}
    </button>
  );
}

// ─── SectionHeading ─────────────────────────────────────────────────────────

/** `label-sm` muted, exactly as the Stitch export heads "Select your role". */
export function SectionHeading({ children, trailing }: { children: ReactNode; trailing?: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-gutter-sm">
      <h2 className="font-label text-label-sm text-on-surface-muted">{children}</h2>
      {trailing}
    </div>
  );
}
