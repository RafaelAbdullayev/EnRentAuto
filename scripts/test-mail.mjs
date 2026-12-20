// Проверка почты: node scripts/test-mail.mjs you@example.com
// Читает SMTP_* из .env проекта. Пароль нигде не печатается.
import { readFileSync } from 'node:fs';
import nodemailer from 'nodemailer';

const env = {};
for (const line of readFileSync(new URL('../.env', import.meta.url), 'utf8').split('\n')) {
  const m = line.match(/^([A-Z_]+)=(.*)$/);
  if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, '');
}
const to = process.argv[2];
if (!to) { console.error('Укажи адрес: node scripts/test-mail.mjs you@example.com'); process.exit(1); }
if (!env.SMTP_HOST) { console.error('В .env нет SMTP_HOST'); process.exit(1); }

const port = Number(env.SMTP_PORT || 587);
const t = nodemailer.createTransport({
  host: env.SMTP_HOST, port, secure: port === 465,
  auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASSWORD } : undefined,
  connectionTimeout: 10000, greetingTimeout: 10000, socketTimeout: 15000,
});
try {
  await t.verify();
  console.log('1/2 соединение и вход: OK');
  const from = env.SMTP_FROM || `EnRentAuto <${env.SMTP_USER}>`;
  const info = await t.sendMail({ from, to, subject: 'EnRentAuto — проверка почты', text: 'Если вы читаете это письмо, почта сайта настроена.' });
  console.log('2/2 письмо отправлено:', info.response);
} catch (e) {
  console.error('ОШИБКА:', e.code || '', e.message);
  process.exit(1);
}
