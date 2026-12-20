/**
 * Уведомления владельцу в Telegram через бота.
 *
 * Настраивается переменными окружения TELEGRAM_BOT_TOKEN и TELEGRAM_CHAT_ID.
 * Нет настроек — ничего не отправляется. Ошибка Telegram никогда не роняет
 * запрос: бронь важнее уведомления, поэтому сбой только пишется в журнал.
 */
const TOKEN = process.env.TELEGRAM_BOT_TOKEN?.trim();
const CHAT_ID = process.env.TELEGRAM_CHAT_ID?.trim();
// Адрес API можно заменить (прокси), если Telegram с сервера не открывается.
const API = (process.env.TELEGRAM_API_URL?.trim() || 'https://api.telegram.org').replace(/\/$/, '');

/** Логин бота без @ — для ссылки «Получать статус в Telegram» на сайте. */
export const TELEGRAM_BOT_USERNAME = process.env.TELEGRAM_BOT_USERNAME?.trim().replace(/^@/, '') || '';

export function isTelegramConfigured(): boolean {
  return Boolean(TOKEN && CHAT_ID);
}

/** Текст идёт в режиме HTML: данные клиента должны быть безопасно экранированы. */
export function tgEscape(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/** chatId не указан — пишем владельцу. */
export async function sendTelegram(html: string, chatId: string | undefined = CHAT_ID): Promise<boolean> {
  if (!TOKEN || !chatId) return false;
  try {
    const response = await fetch(`${API}/bot${TOKEN}/sendMessage`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text: html.slice(0, 3500),
        parse_mode: 'HTML',
        disable_web_page_preview: true,
      }),
      // Telegram завис — не держим запрос клиента.
      signal: AbortSignal.timeout(8_000),
    });
    if (!response.ok) {
      // Токен в журнал не пишем — только код ответа.
      console.error('[telegram] ответ', response.status);
      return false;
    }
    return true;
  } catch (error) {
    console.error('[telegram] не удалось отправить:', error instanceof Error ? error.message : error);
    return false;
  }
}
