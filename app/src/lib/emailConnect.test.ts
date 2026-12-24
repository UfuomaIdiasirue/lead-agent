import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EMAIL_PROVIDERS, providerById, emailConnectProblem, emailConnectPayload } from './emailConnect';
const base = { provider: 'spacemail', host: 'mail.spacemail.com', port: 465, security: 'ssl' as const, fromEmail: 'ufuoma@bestieconnect.com', fromName: 'Ufuoma', username: 'ufuoma@bestieconnect.com', password: 'x', dailyCap: '20' };
test('presets cover Spacemail, Titan and custom', () => {
  assert.equal(providerById('spacemail').host, 'mail.spacemail.com');
  assert.equal(providerById('titan').host, 'smtp.titan.email');
  assert.equal(providerById('outlook').security, 'starttls');
  assert.ok(EMAIL_PROVIDERS.some((p) => p.id === 'custom'));
});
test('validation blocks bad email/host/port/cap, accepts good', () => {
  assert.equal(emailConnectProblem(base), null);
  assert.ok(emailConnectProblem({ ...base, fromEmail: 'nope' }));
  assert.ok(emailConnectProblem({ ...base, host: 'not a host' }));
  assert.ok(emailConnectProblem({ ...base, port: 0 }));
  assert.ok(emailConnectProblem({ ...base, dailyCap: '9999' }));
  assert.ok(emailConnectProblem({ ...base, password: '' }));
});
test('payload normalises and caps name', () => {
  const p = emailConnectPayload({ ...base, host: 'MAIL.Spacemail.com', dailyCap: '' });
  assert.equal(p.host, 'mail.spacemail.com'); assert.equal(p.dailyCap, null);
});
