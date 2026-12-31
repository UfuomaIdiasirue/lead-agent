/** Pure Telegram alerts rules shared by the function and its tests.
 *  The bot token is a secret: it is never returned, logged or included
 *  in an error message by anything in this file. */

/** BotFather tokens look like 123456789:AA... (digits, colon, 35 chars). */
export function telegramTokenProblem(token: string): string | null {
  const t = String(token ?? '').trim();
  if (!t) return 'Paste the bot token from BotFather.';
  if (!/^\d{5,}:[A-Za-z0-9_-]{30,}$/.test(t)) {
    return 'That does not look like a BotFather token. Copy the whole token BotFather sent you.';
  }
  return null;
}

/** Chat IDs are numbers; group chats are negative. Blank means
 *  "find it from the latest /start message" during connect. */
export function telegramChatIdProblem(chatId: string): string | null {
  const c = String(chatId ?? '').trim();
  if (!c) return null;
  if (!/^-?\d{3,}$/.test(c)) {
    return 'Chat ID should be a number. Leave it blank and Lead Agent will find it after you press Start on your bot.';
  }
  return null;
}

/** Show only the last 4 digits of a saved chat ID. */
export function maskChatId(chatId: string): string {
  const c = String(chatId ?? '').trim();
  return c.length <= 4 ? '••••' : `••••${c.slice(-4)}`;
}

export interface TelegramUpdate {
  message?: {
    text?: string;
    chat?: { id?: number | string; type?: string; first_name?: string; username?: string };
  };
}

/** Latest private chat that sent /start (or any message) to the bot.
 *  Used so the owner never has to hunt for a chat ID by hand. */
export function chatIdFromUpdates(updates: unknown): { chatId: string; name: string } | null {
  if (!Array.isArray(updates)) return null;
  let found: { chatId: string; name: string } | null = null;
  for (const update of updates as TelegramUpdate[]) {
    const chat = update?.message?.chat;
    if (!chat || chat.id == null || chat.type !== 'private') continue;
    found = {
      chatId: String(chat.id),
      name: String(chat.first_name ?? chat.username ?? '').trim().slice(0, 60),
    };
  }
  return found;
}

/** Plain alert text for Telegram. No links with secrets, no markup. */
export function telegramAlertText(title: string): string {
  return [
    'Lead Agent reminder',
    '',
    String(title ?? '').trim().slice(0, 500),
    '',
    'Open Lead Agent and check Finish setup for the full alert list.',
    'Turn Telegram reminders off in Finish setup to stop these.',
  ].join('\n');
}

export const TELEGRAM_TEST_TEXT = [
  'Lead Agent test message',
  '',
  'Telegram alerts are connected. Deadline and competitor reminders you tick in Finish setup will arrive here.',
  'Nothing else was sent.',
].join('\n');

/** Safe error wording: Telegram's own description, never the token/URL. */
export function telegramErrorNote(description: unknown): string {
  const text = String(description ?? '').replace(/\d{5,}:[A-Za-z0-9_-]{20,}/g, '[hidden]').slice(0, 160);
  if (/chat not found/i.test(text)) {
    return 'Telegram could not find that chat. Open your bot in Telegram, press Start, then connect again.';
  }
  if (/bot was blocked/i.test(text)) {
    return 'Your bot is blocked in Telegram. Unblock it, press Start, then try again.';
  }
  if (/unauthorized/i.test(text)) {
    return 'Telegram rejected that bot token. Copy the current token from BotFather and try again.';
  }
  return text ? `Telegram said: ${text}` : 'Telegram did not accept that. Check the token and chat, then try again.';
}
