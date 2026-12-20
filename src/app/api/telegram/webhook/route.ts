import { NextResponse, type NextRequest } from 'next/server';
import { timingSafeEqual } from 'node:crypto';
import { prisma } from '@/lib/prisma';
import { sendTelegram } from '@/lib/telegram';
import { clientMessage, noteMessage, safeLocale } from '@/lib/bookingNotify';

export const runtime = 'nodejs';

const SECRET = process.env.TELEGRAM_WEBHOOK_SECRET?.trim();

/** Совпадение секрета без утечки по времени ответа. */
function secretOk(given: string | null): boolean {
  if (!SECRET || !given) return false;
  const a = Buffer.from(given);
  const b = Buffer.from(SECRET);
  return a.length === b.length && timingSafeEqual(a, b);
}

interface TgUpdate {
  message?: {
    text?: string;
    chat?: { id?: number; type?: string };
    from?: { language_code?: string };
  };
}

/**
 * POST /api/telegram/webhook — сюда Telegram присылает сообщения боту.
 *
 * Клиент нажимает на сайте «Получать статус в Telegram» → открывается бот со
 * ссылкой вида /start ER-XXXXXX. Здесь мы привязываем его чат к заказу.
 * Подлинность запроса подтверждает секретный заголовок, который Telegram
 * подставляет сам (задаётся при регистрации вебхука).
 *
 * Всегда отвечаем 200: иначе Telegram начнёт слать запрос повторно.
 */
export async function POST(request: NextRequest) {
  if (!SECRET) return NextResponse.json({ error: 'not configured' }, { status: 503 });
  if (!secretOk(request.headers.get('x-telegram-bot-api-secret-token'))) {
    return NextResponse.json({ error: 'forbidden' }, { status: 403 });
  }

  try {
    const update = (await request.json().catch(() => null)) as TgUpdate | null;
    const msg = update?.message;
    const chatId = msg?.chat?.id;
    // Только личные диалоги: в группы и каналы привязку не делаем.
    if (!msg || msg.chat?.type !== 'private' || typeof chatId !== 'number') {
      return NextResponse.json({ ok: true });
    }
    const chat = String(chatId);
    const text = (msg.text ?? '').slice(0, 64).trim();
    // Язык интерфейса Telegram подсказывает язык ответа, когда заказа ещё нет.
    const hint = safeLocale((msg.from?.language_code ?? '').slice(0, 2).toLowerCase());

    const match = /^\/start\s+(ER-[A-Z0-9]{4,10})$/i.exec(text);
    if (!match) {
      await sendTelegram(noteMessage('help', hint), chat);
      return NextResponse.json({ ok: true });
    }

    const booking = await prisma.booking.findUnique({
      where: { code: match[1].toUpperCase() },
      include: { car: { select: { brand: true, model: true } } },
    });
    if (!booking) {
      await sendTelegram(noteMessage('notFound', hint), chat);
      return NextResponse.json({ ok: true });
    }

    // Первый, кто привязал заказ, остаётся владельцем привязки: по одному
    // коду чужой Telegram не должен перехватить уведомления.
    if (booking.telegramChatId && booking.telegramChatId !== chat) {
      await sendTelegram(noteMessage('already', hint), chat);
      return NextResponse.json({ ok: true });
    }
    if (!booking.telegramChatId) {
      await prisma.booking.update({ where: { id: booking.id }, data: { telegramChatId: chat } });
    }
    await sendTelegram(clientMessage('bound', booking.locale, booking), chat);
  } catch (error) {
    console.error('[telegram:webhook] ошибка:', error instanceof Error ? error.message : error);
  }
  return NextResponse.json({ ok: true });
}
