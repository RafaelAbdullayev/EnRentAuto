// Подключает бота к сайту, чтобы клиенты могли привязать свой Telegram к заказу.
//   node scripts/telegram-webhook.mjs
// Читает TELEGRAM_BOT_TOKEN из .env, сам создаёт секрет и пишет в .env
// TELEGRAM_WEBHOOK_SECRET и TELEGRAM_BOT_USERNAME, затем регистрирует вебхук.
// После запуска перезапусти сайт: systemctl restart enrentauto
import { randomBytes } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';

const path = new URL('../.env', import.meta.url);
let text = readFileSync(path, 'utf8');
const get = (k) => (text.match(new RegExp(`^${k}=(.*)$`, 'm')) || [])[1]?.replace(/^["']|["']$/g, '');
const set = (k, v) => { text = text.replace(new RegExp(`\\n?^${k}=.*$`, 'm'), '').trimEnd() + `\n${k}="${v}"\n`; };

const token = get('TELEGRAM_BOT_TOKEN');
const site = (get('NEXT_PUBLIC_SITE_URL') || 'https://enrentauto.az').replace(/\/$/, '');
if (!token) { console.error('В .env нет TELEGRAM_BOT_TOKEN'); process.exit(1); }

const api = (m, body) => fetch(`https://api.telegram.org/bot${token}/${m}`, {
  method: 'POST', headers: { 'content-type': 'application/json' },
  body: JSON.stringify(body || {}), signal: AbortSignal.timeout(10000),
}).then((r) => r.json());

try {
  const me = await api('getMe');
  if (!me.ok) { console.error('Токен не подошёл:', me.description); process.exit(1); }
  console.log('1/3 бот: @' + me.result.username);

  const secret = get('TELEGRAM_WEBHOOK_SECRET') || randomBytes(24).toString('hex');
  set('TELEGRAM_WEBHOOK_SECRET', secret);
  set('TELEGRAM_BOT_USERNAME', me.result.username);
  writeFileSync(path, text, { mode: 0o600 });
  console.log('2/3 секрет и логин бота записаны в .env');

  const r = await api('setWebhook', {
    url: `${site}/api/telegram/webhook`,
    secret_token: secret,
    allowed_updates: ['message'],
    drop_pending_updates: true,
  });
  console.log(r.ok ? '3/3 вебхук зарегистрирован: ' + site + '/api/telegram/webhook' : 'ОШИБКА вебхука: ' + r.description);
  if (r.ok) console.log('Теперь перезапусти сайт: systemctl restart enrentauto');
  process.exit(r.ok ? 0 : 1);
} catch (e) { console.error('ОШИБКА:', e.message); process.exit(1); }
