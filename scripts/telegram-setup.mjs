// Настройка уведомлений в Telegram.
//   1) в .env уже лежит TELEGRAM_BOT_TOKEN
//   2) ты написал боту любое сообщение (например, /start)
//   3) node scripts/telegram-setup.mjs   — найдёт твой chat id, запишет его в .env
//      и пришлёт тестовое сообщение. Токен нигде не печатается.
import { readFileSync, writeFileSync } from 'node:fs';

const path = new URL('../.env', import.meta.url);
let text = readFileSync(path, 'utf8');
const get = (k) => (text.match(new RegExp(`^${k}=(.*)$`, 'm')) || [])[1]?.replace(/^["']|["']$/g, '');
const token = get('TELEGRAM_BOT_TOKEN');
if (!token) { console.error('В .env нет TELEGRAM_BOT_TOKEN'); process.exit(1); }

const api = (m, body) =>
  fetch(`https://api.telegram.org/bot${token}/${m}`, {
    method: body ? 'POST' : 'GET',
    headers: { 'content-type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(10000),
  }).then((r) => r.json());

try {
  const me = await api('getMe');
  if (!me.ok) { console.error('Токен не подошёл:', me.description); process.exit(1); }
  console.log('1/3 бот найден: @' + me.result.username);

  let chat = get('TELEGRAM_CHAT_ID');
  if (!chat) {
    const upd = await api('getUpdates');
    const msg = [...(upd.result || [])].reverse().find((u) => u.message?.chat?.type === 'private');
    if (!msg) { console.error('Нет сообщений боту. Открой бота в Telegram, нажми Start, напиши «привет» и запусти снова.'); process.exit(1); }
    chat = String(msg.message.chat.id);
    text = text.replace(/\n?TELEGRAM_CHAT_ID=.*$/m, '').trimEnd() + `\nTELEGRAM_CHAT_ID="${chat}"\n`;
    writeFileSync(path, text, { mode: 0o600 });
    console.log('2/3 chat id найден и записан в .env');
  } else console.log('2/3 chat id уже есть в .env');

  const sent = await api('sendMessage', { chat_id: chat, text: '✅ EnRentAuto: уведомления о заявках подключены.' });
  console.log(sent.ok ? '3/3 тестовое сообщение отправлено — проверь Telegram' : 'ОШИБКА отправки: ' + sent.description);
  process.exit(sent.ok ? 0 : 1);
} catch (e) {
  console.error('ОШИБКА:', e.message);
  process.exit(1);
}
