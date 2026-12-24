import { cleanInline } from './markdown';
import type { PitchInput } from './jobFinder';

export type TemplateCategory = 'First message' | 'Follow-up' | 'Objections' | 'Closing' | 'Referral and win-back';
export interface SalesTemplate { id: string; category: TemplateCategory; title: string; channel: string; body: string; when: string }

export function salesTemplates(i: PitchInput): SalesTemplate[] {
  const b = cleanInline(i.business) || 'We';
  const client = cleanInline(i.client) || cleanInline(i.audience) || 'there';
  const problem = cleanInline(i.problem) || 'the problem you mentioned';
  const solution = cleanInline(i.solution) || 'our service';
  const proof = cleanInline(i.proof);
  const price = cleanInline(i.price);
  const next = cleanInline(i.nextStep) || 'Reply yes and we start this week.';
  const site = cleanInline(i.website);
  const proofLine = proof ? ` Proof: ${proof}.` : ' Happy to share proof if useful.';
  const priceLine = price ? ` Price: ${price}.` : '';
  const t = (id: string, category: TemplateCategory, title: string, channel: string, when: string, body: string): SalesTemplate =>
    ({ id, category, title, channel, when, body });
  return [
    t('cold-wa', 'First message', 'Cold WhatsApp opener', 'WhatsApp', 'First contact, short and respectful', `Hello ${client}, ${b} helps with ${problem}. ${solution}.${proofLine} Can I send a short example? Reply STOP to opt out.`),
    t('cold-email', 'First message', 'Cold email opener', 'Email', 'First contact with a clear subject', `Subject: Quick idea for ${problem}\n\nHello ${client},\n\n${b} — ${solution}.${proofLine}${priceLine}\n\n${next}${site ? `\n\n${site}` : ''}`),
    t('problem-first', 'First message', 'Problem-first opener', 'Any', 'They publicly stated the problem', `Hi ${client}, saw you mentioned ${problem}. ${b} built ${solution} for exactly that.${proofLine} Want a 10-minute look?`),
    t('partner', 'First message', 'Partnership pitch', 'Email / DM', 'Partner, distributor or community', `Hello ${client}, ${b} serves people with ${problem}. Could we partner — you introduce, we deliver ${solution} and share revenue we agree in writing? ${next}`),
    t('follow-1', 'Follow-up', 'Gentle follow-up (day 3)', 'Any', 'No reply after 3 days', `Hi ${client}, just checking — is ${problem} still a priority? ${solution} can start small.${priceLine} ${next}`),
    t('follow-2', 'Follow-up', 'Value follow-up (day 7)', 'Any', 'No reply after a week; give value, not pressure', `Hi ${client}, one useful tip for ${problem}: start with the smallest fix that proves value, then scale. That is how ${b} works too.${proofLine} Want us to map it for you?`),
    t('follow-break', 'Follow-up', 'Break-up message (day 14)', 'Any', 'Last follow-up; polite close', `Hi ${client}, I will close this for now so I do not disturb you. If ${problem} comes back, reply here and ${b} will help. Thank you.`),
    t('obj-price', 'Objections', '“Too expensive”', 'Any', 'Price objection', `I understand. Start smaller and prove value first${price ? ` — full price is ${price}` : ''}. If it does not help, you stop. Shall we do the small start?`),
    t('obj-time', 'Objections', '“No time / later”', 'Any', 'Timing objection', `Fair. ${next} We do the heavy work; you only approve. If later is better, tell me the month and I will check once then.`),
    t('obj-trust', 'Objections', '“How do I know it works?”', 'Any', 'Trust objection — only true proof', `${proof ? `Real proof: ${proof}.` : 'I will not invent proof.'} Start with a small paid test, judge the result yourself, then decide. ${next}`),
    t('obj-rival', 'Objections', '“We use a competitor”', 'Any', 'Switching pitch, no bad-mouthing', `Good — keep what works. Where ${b} may help is ${problem}: ${solution}. Try us on one small piece beside your current tool and compare.`),
    t('close-soft', 'Closing', 'Soft close', 'Any', 'They showed interest', `${client}, shall we start with the smallest step?${priceLine} ${next} I will confirm everything in writing before you pay anything.`),
    t('close-choice', 'Closing', 'Choice close', 'Any', 'Give two easy options', `Two easy options: (1) start small this week, or (2) a short call first to answer questions. Which suits you, ${client}?`),
    t('quote-send', 'Closing', 'Sending a quote', 'Email / WhatsApp', 'With your payment link from Sell', `Hello ${client}, here is your quote for ${solution}.${priceLine} It covers exactly what we agreed — nothing hidden. Pay only through the link I send from Sell, and I confirm receipt before starting.`),
    t('referral', 'Referral and win-back', 'Ask for a referral', 'Any', 'Happy customer', `Thank you for trusting ${b}. Who else struggles with ${problem}? One introduction helps us a lot — I will treat them well and keep you updated.`),
    t('winback', 'Referral and win-back', 'Win-back old customer', 'Any', 'Past customer, with opt-out', `Hello ${client}, we miss you at ${b}. ${solution} is better now.${proofLine} Come back with a small restart? Reply STOP to opt out.`),
    t('testimonial', 'Referral and win-back', 'Ask for a testimonial', 'Any', 'After a good result; permission first', `Hi ${client}, glad ${solution} helped. May I quote your words publicly? One honest sentence is enough, and I will show you the exact text before posting.`),
    t('upsell', 'Referral and win-back', 'Upsell / bigger plan', 'Any', 'Current customer ready for more', `${client}, you are getting value from ${solution}. The next level adds more for ${problem}.${priceLine} Want me to show the difference in 5 minutes?`),
  ];
}
export const TEMPLATE_CATEGORIES: ('All' | TemplateCategory)[] = ['All', 'First message', 'Follow-up', 'Objections', 'Closing', 'Referral and win-back'];
