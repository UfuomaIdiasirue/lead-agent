import assert from 'node:assert/strict';
import test from 'node:test';
import {
  TELEGRAM_TEST_TEXT, chatIdFromUpdates, maskChatId, telegramChatIdProblem,
  telegramErrorNote, telegramTokenProblem,
} from '../../../supabase/functions/telegram-alerts/lib';

const fakeToken = '123456789:AAEabcdefghijklmnopqrstuvwxyz01234';

test('telegram: token and chat ID validation, blank chat ID allowed', () => {
  assert.equal(telegramTokenProblem(fakeToken), null);
  assert.match(telegramTokenProblem('') ?? '', /Paste the bot token/);
  assert.match(telegramTokenProblem('not-a-token') ?? '', /does not look like/);
  assert.equal(telegramChatIdProblem(''), null);
  assert.equal(telegramChatIdProblem('123456789'), null);
  assert.equal(telegramChatIdProblem('-1001234567890'), null);
  assert.match(telegramChatIdProblem('@someone') ?? '', /should be a number/);
});

test('telegram: chat ID found from latest private Start, groups ignored', () => {
  const updates = [
    { message: { text: '/start', chat: { id: 111, type: 'private', first_name: 'First' } } },
    { message: { text: 'hi', chat: { id: -999, type: 'group', first_name: 'Group' } } },
    { message: { text: '/start', chat: { id: 222, type: 'private', first_name: 'Owner' } } },
  ];
  assert.deepEqual(chatIdFromUpdates(updates), { chatId: '222', name: 'Owner' });
  assert.equal(chatIdFromUpdates([]), null);
  assert.equal(chatIdFromUpdates('junk'), null);
});

test('telegram: masking and errors never expose the token', () => {
  assert.equal(maskChatId('123456789'), '••••6789');
  assert.equal(maskChatId('12'), '••••');
  const note = telegramErrorNote(`Unauthorized for bot ${fakeToken}`);
  assert.doesNotMatch(note, /AAEabcdefghijklmnopqrstuvwxyz/);
  assert.match(telegramErrorNote('Bad Request: chat not found'), /press Start/);
  assert.match(TELEGRAM_TEST_TEXT, /Nothing else was sent/);
});
