/** Connect your own custom email (any provider) — presets + validation.
 * The password/app password is sent once over HTTPS to the server, verified
 * by a login test, then stored encrypted server-side. It is never saved in
 * the browser, never shown again, and never goes in chat. */
export type SmtpSecurity = 'ssl' | 'starttls';
export interface EmailProvider {
  id: string; name: string; host: string; port: number; security: SmtpSecurity;
  hint: string;
}
export const EMAIL_PROVIDERS: EmailProvider[] = [
  { id: 'spacemail', name: 'Spacemail', host: 'mail.spacemail.com', port: 465, security: 'ssl', hint: 'Username is your full Spacemail address.' },
  { id: 'titan', name: 'Titan Email', host: 'smtp.titan.email', port: 465, security: 'ssl', hint: 'Username is your full Titan address.' },
  { id: 'gmail', name: 'Gmail / Google Workspace', host: 'smtp.gmail.com', port: 465, security: 'ssl', hint: 'Use a Google App Password, not your normal password.' },
  { id: 'outlook', name: 'Outlook / Microsoft 365', host: 'smtp.office365.com', port: 587, security: 'starttls', hint: 'Use an app password if your account has two-step sign-in.' },
  { id: 'yahoo', name: 'Yahoo Mail', host: 'smtp.mail.yahoo.com', port: 465, security: 'ssl', hint: 'Use a Yahoo app password.' },
  { id: 'zoho', name: 'Zoho Mail', host: 'smtp.zoho.com', port: 465, security: 'ssl', hint: 'Use an app password if two-factor is on.' },
  { id: 'custom', name: 'Other custom email', host: '', port: 465, security: 'ssl', hint: 'Copy the sending (SMTP) server and port from your email provider.' },
];
export const providerById = (id: string) => EMAIL_PROVIDERS.find((p) => p.id === id) ?? EMAIL_PROVIDERS[EMAIL_PROVIDERS.length - 1];

export interface EmailConnectInput {
  provider: string; host: string; port: number; security: SmtpSecurity;
  fromEmail: string; fromName: string; username: string; password: string; dailyCap: string;
}
export const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
export const HOST_RE = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/i;

export function emailConnectProblem(i: EmailConnectInput): string | null {
  if (!EMAIL_RE.test(i.fromEmail.trim())) return 'Type the email address messages should come from.';
  if (!i.username.trim()) return 'Type the mailbox username — usually your full email address.';
  if (!i.password) return 'Type the mailbox password or app password. It is stored encrypted and never shown again.';
  if (!HOST_RE.test(i.host.trim())) return 'Type the sending server, for example mail.spacemail.com.';
  if (!Number.isInteger(i.port) || i.port < 1 || i.port > 65535) return 'Port should be 465 (SSL) or 587 (STARTTLS) for most providers.';
  if (i.dailyCap.trim()) {
    const cap = Number(i.dailyCap);
    if (!Number.isInteger(cap) || cap < 1 || cap > 5000) return 'Daily cap should be a whole number from 1 to 5000, or blank.';
  }
  return null;
}
/** Payload for the server connect call. Password included once, never persisted client-side. */
export function emailConnectPayload(i: EmailConnectInput) {
  return {
    action: 'connect', provider: i.provider, host: i.host.trim().toLowerCase(),
    port: i.port, security: i.security, fromEmail: i.fromEmail.trim().toLowerCase(),
    fromName: i.fromName.trim().slice(0, 80), username: i.username.trim(),
    password: i.password, dailyCap: i.dailyCap.trim() ? Number(i.dailyCap) : null,
  };
}
