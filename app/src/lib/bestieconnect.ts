/**
 * BestieConnect integration — Lead Agent side (audit-first, 23 Dec 2026).
 * Audit facts (workspace/bestieconnect/audit/BESTIECONNECT_AUDIT.md):
 * BestieConnect is a React+Supabase wellbeing app; it has NO tasks/projects/
 * teams tables and NO API/Edge Functions yet. So this slice is linking
 * readiness + sync design + payload builders. Nothing here modifies
 * BestieConnect, and no sync runs until its API + secrets exist.
 * Wellbeing rule: aggregate only, cohort >= 5, never individual data.
 */
export const COHORT_MIN = 5;
export const BC_SECRET_NAMES = ['BESTIECONNECT_API_URL', 'BESTIECONNECT_API_KEY', 'BESTIECONNECT_WEBHOOK_SECRET'];
export const BC_SCOPES = [
  { id: 'leads_to_tasks', label: 'Send leads to BestieConnect as team tasks', direction: 'Lead Agent → BestieConnect' },
  { id: 'campaigns_to_tasks', label: 'Send campaigns to BestieConnect as team tasks', direction: 'Lead Agent → BestieConnect' },
  { id: 'wellbeing_aggregate', label: 'Receive wellbeing aggregates (team level only, 5+ people)', direction: 'BestieConnect → Lead Agent' },
  { id: 'task_status', label: 'Receive task status updates (done / in progress)', direction: 'BestieConnect → Lead Agent' },
] as const;
export type BcScope = typeof BC_SCOPES[number]['id'];
export interface BcLink {
  companyName: string; companyId: string; siteUrl: string;
  scopes: BcScope[]; consentBy: string; consentAt: string; // ISO, '' = not consented
}
export const EMPTY_LINK: BcLink = { companyName: '', companyId: '', siteUrl: '', scopes: [], consentBy: '', consentAt: '' };
export function readBcLink(icp: unknown): BcLink {
  const raw = (icp as { bestieconnect?: Partial<BcLink> } | null)?.bestieconnect;
  if (!raw) return { ...EMPTY_LINK };
  return {
    companyName: String(raw.companyName ?? ''), companyId: String(raw.companyId ?? ''),
    siteUrl: String(raw.siteUrl ?? ''),
    scopes: Array.isArray(raw.scopes) ? raw.scopes.filter((s): s is BcScope => BC_SCOPES.some(x => x.id === s)) : [],
    consentBy: String(raw.consentBy ?? ''), consentAt: String(raw.consentAt ?? ''),
  };
}
export function validateLink(link: BcLink): string[] {
  const errs: string[] = [];
  if (!link.companyName.trim()) errs.push('BestieConnect company name is required');
  if (!link.companyId.trim()) errs.push('BestieConnect company ID is required (from its company settings, once available)');
  if (link.siteUrl && !/^https:\/\//.test(link.siteUrl.trim())) errs.push('Site URL must start with https://');
  if (!link.scopes.length) errs.push('Choose at least one permission scope');
  if (!link.consentAt) errs.push('Consent must be recorded before linking');
  return errs;
}
/** Deterministic idempotency key: same entity+version always same key, so retries never duplicate. */
export function idempotencyKey(workspaceId: string, entityType: string, entityId: string, version: string): string {
  const s = `${workspaceId}:${entityType}:${entityId}:${version}`;
  let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0;
  return `la_${entityType}_${h.toString(36)}_${entityId.slice(0, 8)}`;
}
const FORBIDDEN = ['mood', 'vent', 'gratitude', 'addiction', 'therapist', 'crisis', 'relationship', 'burnout_risk', 'health'];
/** Strip any wellbeing/individual fields before anything leaves Lead Agent. */
export function stripForbidden<T extends Record<string, unknown>>(obj: T): T {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) if (!FORBIDDEN.some(f => k.toLowerCase().includes(f))) out[k] = v;
  return out as T;
}
export interface LeadLike { id: string; name: string; stage: string; score: number | null; country?: string | null; updated_at?: string }
export function leadToTask(workspaceId: string, lead: LeadLike) {
  return stripForbidden({
    type: 'lead_task', title: `Follow up lead: ${lead.name}`,
    body: `Stage ${lead.stage}${lead.score != null ? `, score ${lead.score}` : ''}${lead.country ? `, ${lead.country}` : ''}. Open in Lead Agent to see evidence.`,
    source: 'lead-agent', entity_id: lead.id,
    idempotency_key: idempotencyKey(workspaceId, 'lead', lead.id, lead.updated_at ?? lead.stage),
  });
}
export function campaignToTasks(workspaceId: string, campaign: { id: string; name: string; channel?: string; goal?: string }) {
  return [stripForbidden({
    type: 'campaign_task', title: `Campaign: ${campaign.name}`,
    body: `${campaign.channel ? `Channel ${campaign.channel}. ` : ''}${campaign.goal ?? ''} Approve every post/send in Lead Agent first.`,
    source: 'lead-agent', entity_id: campaign.id,
    idempotency_key: idempotencyKey(workspaceId, 'campaign', campaign.id, campaign.name),
  })];
}
/** Dedupe a sync batch by idempotency key (safe retries). */
export function dedupeSync<T extends { idempotency_key: string }>(items: T[]): T[] {
  const seen = new Set<string>(); return items.filter(i => seen.has(i.idempotency_key) ? false : (seen.add(i.idempotency_key), true));
}
/** Wellbeing aggregate guard: below cohort minimum, return null — never show. */
export function wellbeingAggregate(cohortSize: number, value: number): { cohortSize: number; value: number } | null {
  if (!Number.isFinite(cohortSize) || cohortSize < COHORT_MIN) return null;
  return { cohortSize, value };
}
export function readiness(link: BcLink, secretsSet: boolean) {
  const errs = validateLink(link);
  return [
    { step: 'Link details + consent saved in Lead Agent', done: errs.length === 0, note: errs[0] ?? 'Saved and read-back verified' },
    { step: 'BestieConnect tasks/projects API exists', done: false, note: 'Audit: no tasks/projects tables or API yet — needs BestieConnect Phase 0/1 approval' },
    { step: 'API key + webhook secret in Supabase Secrets', done: secretsSet, note: BC_SECRET_NAMES.join(', ') + ' (never in chat)' },
    { step: 'Deploy bestieconnect-sync Edge Function', done: false, note: 'Code in repo: supabase/functions/bestieconnect-sync' },
    { step: 'Test sync one lead, check no duplicate on retry', done: false, note: 'Idempotency key must return the same task' },
  ];
}
export const BC_CONTRACT = [
  'POST /tasks  {type,title,body,source,entity_id,idempotency_key} → 201 {task_id} | 200 {task_id, duplicate:true}',
  'POST /webhooks/lead-agent  signed HMAC-SHA256 (BESTIECONNECT_WEBHOOK_SECRET), events: task.updated, wellbeing.aggregate',
  'wellbeing.aggregate payload: {company_id, cohort_size>=5, metric, value, period} — individual data rejected',
  'Auth: Bearer API key, scoped per company; revoke = unlink. No passwords stored in Lead Agent.',
  'Retries: exponential backoff, same idempotency_key; conflicts return current state, never overwrite silently.',
];
