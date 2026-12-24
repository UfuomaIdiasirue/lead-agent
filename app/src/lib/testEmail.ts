/** Send-test-to-self: no business/draft needed. Recipient approval + self only. */
export const TEST_SUBJECT = 'Lead Agent test email';
export const TEST_BODY = [
  'Hello Ufuoma,',
  '',
  'This is one test email from Lead Agent through your Spacemail mailbox.',
  'If you can read this, sending works. Nothing else was sent.',
  '',
  'Opt out: reply STOP and no more messages will be sent.',
].join('\n');

export function testEmailProblem(to: string, approved: boolean): string | null {
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(to.trim())) return 'Type a valid email address to send the test to.';
  if (!approved) return 'Tick the approval box first — one test email, only to that address.';
  return null;
}
