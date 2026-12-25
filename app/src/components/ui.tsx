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
      'bg-teal-glow text-[#04211c] shadow-[0_6px_18px_rgba(45,212,191,0.22)] hover:brightness-110 active:scale-[0.99] disabled:opacity-50 disabled:shadow-none',
    ghost:
      'border border-navy-600 bg-navy-800/50 text-mist-200 hover:border-teal-glow/60 hover:bg-navy-800 hover:text-mist-100 active:scale-[0.99] disabled:opacity-50',
    danger:
      'border border-red-900/80 bg-red-950/30 text-red-300 hover:border-red-500 active:scale-[0.99] disabled:opacity-50',
  }[variant];
  return (
    <button
      type={type}
      className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-glow focus-visible:ring-offset-2 focus-visible:ring-offset-navy-950 disabled:cursor-not-allowed ${styles} ${className}`}
      {...props}
    />
  );
}

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <section className={`rounded-2xl border border-navy-700/60 bg-navy-900/90 p-5 sm:p-7 ${className}`}>
      {children}
    </section>
  );
}

export function ErrorNote({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <p role="alert" className="rounded-xl border border-red-800/70 bg-red-950/50 px-4 py-3 text-sm text-red-200">
      {cleanInline(message)}
    </p>
  );
}

export function EmptyState({ title, body }: { title: string; body: string }) {
  return (
    <div className="rounded-2xl border border-dashed border-navy-600/80 bg-navy-900/40 px-4 py-10 text-center">
      <p className="font-semibold text-mist-100">{cleanInline(title)}</p>
      <p className="mx-auto mt-1 max-w-md text-sm text-mist-400">{cleanInline(body)}</p>
    </div>
  );
}

export function Spinner({ label = 'Loading…' }: { label?: string }) {
  return (
    <p role="status" aria-live="polite" className="flex items-center justify-center gap-3 py-12 text-center text-sm text-mist-300">
      <span aria-hidden="true" className="h-5 w-5 animate-spin rounded-full border-2 border-navy-600 border-t-teal-glow" />
      {cleanInline(label)}
    </p>
  );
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

/** Copy with honest feedback: resolves true only when clipboard worked. */
export async function copyText(text: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(text); return true; } catch { return false; }
}
export function NoWorkspace() {
  return <EmptyState title="Loading your workspace…" body="If this stays, refresh the page or pick a workspace from the menu at the top." />;
}
