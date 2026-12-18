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
