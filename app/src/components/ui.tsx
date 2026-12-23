import { cleanInline } from '../lib/markdown';
import { cloneElement, isValidElement, useId, type ButtonHTMLAttributes, type ReactElement, type ReactNode } from 'react';

export function Logo() {
  return (
    <span className="flex items-center gap-2">
      <svg viewBox="0 0 64 64" className="h-8 w-8" aria-hidden="true">
        <rect width="64" height="64" rx="14" fill="#0b1f30" />
        <circle cx="32" cy="32" r="20" fill="none" stroke="#134e4a" strokeWidth="3" />
        <circle cx="32" cy="32" r="11" fill="none" stroke="#0f766e" strokeWidth="3" />
        <circle cx="32" cy="32" r="3.5" fill="#2dd4bf" />
        <path d="M32 32 L47 17" stroke="#2dd4bf" strokeWidth="3" strokeLinecap="round" />
        <circle cx="44" cy="24" r="3" fill="#fcd34d" />
      </svg>
      <span className="text-lg font-bold tracking-tight">Lead Agent</span>
    </span>
  );
}

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'ghost' | 'danger';
};

export function Button({ variant = 'primary', className = '', type = 'button', ...props }: ButtonProps) {
  const styles = {
    primary:
      'bg-teal-500 text-navy-950 hover:bg-teal-glow font-semibold disabled:opacity-50',
    ghost:
      'border border-navy-600 text-mist-200 hover:border-teal-glow hover:text-mist-100 disabled:opacity-50',
    danger:
      'border border-red-900 text-red-300 hover:border-red-500 disabled:opacity-50',
  }[variant];
  return (
    <button
      type={type}
      className={`inline-flex min-h-11 items-center justify-center rounded-xl px-5 py-2.5 text-sm transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-glow focus-visible:ring-offset-2 focus-visible:ring-offset-navy-950 disabled:cursor-not-allowed ${styles} ${className}`}
      {...props}
    />
  );
}

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <section className={`rounded-2xl border border-navy-700/80 bg-navy-900/80 p-5 sm:p-6 ${className}`}>
      {children}
    </section>
  );
}

export function ErrorNote({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <p role="alert" className="rounded-lg border border-red-800 bg-red-950/50 px-3 py-2 text-sm text-red-200">
      {cleanInline(message)}
    </p>
  );
}

export function EmptyState({ title, body }: { title: string; body: string }) {
  return (
    <div className="rounded-xl border border-dashed border-navy-600 px-4 py-8 text-center">
      <p className="font-semibold text-mist-100">{cleanInline(title)}</p>
      <p className="mx-auto mt-1 max-w-md text-sm text-mist-400">{cleanInline(body)}</p>
    </div>
  );
}

export function Spinner({ label = 'Loading…' }: { label?: string }) {
  return <p role="status" aria-live="polite" className="py-10 text-center text-sm text-mist-300" >{cleanInline(label)}</p>;
}

export function Field({
  label, hint, children,
}: {
  label: string;
  hint?: string;
  children: ReactNode;
}) {
  const id = useId();
  const hintId = hint ? `${id}-hint` : undefined;
  const control = isValidElement(children)
    ? cloneElement(children as ReactElement<Record<string, unknown>>, {
        id: (children.props as Record<string, unknown>).id ?? id,
        'aria-describedby': hintId,
      })
    : children;
  return (
    <div>
      <label htmlFor={id}>{label}</label>
      {control}
      {hint ? <p id={hintId} className="mt-1 text-xs text-mist-400">{hint}</p> : null}
    </div>
  );
}
