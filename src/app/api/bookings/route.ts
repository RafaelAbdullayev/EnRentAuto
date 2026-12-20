import { NextResponse, type NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { bookingInputSchema, zodErrors } from '@/lib/validation';
import { checkCarAvailability, generateBookingCode } from '@/lib/availability';
import { calculatePrice } from '@/lib/pricing';
import { logAction } from '@/lib/audit';
import { phoneDigits } from '@/lib/contact';
import { NOTIFY_EMAIL, sendMail } from '@/lib/mail';
import { sendTelegram, tgEscape } from '@/lib/telegram';
import { fmtBaku, safeLocale } from '@/lib/bookingNotify';
import { clientKey, tooManyAttempts } from '@/lib/myBookings';

export const runtime = 'nodejs';

/**
 * Сколько заявок принимаем с одного адреса за час.
 *
 * Без этого предела роут был открыт для трёх разных злоупотреблений сразу:
 * заявки копились в базе; проверка занятости честно считала машины
 * забронированными, и автопарк можно было закрыть целиком; а письмо о
 * заявке уходило на любой указанный адрес, то есть нашей почтой можно было
 * заваливать чужие ящики, портя репутацию отправителя.
 *
 * Пять штук с запасом покрывают живого человека, который бронирует
 * несколько машин подряд.
 */
const MAX_BOOKINGS_PER_HOUR = 5;

/**
 * POST /api/bookings — создание брони (публичный роут, регистрация не нужна).
 *
 * Коды ответов:
 *  201 — бронь создана
 *  422 — ошибки валидации полей (fields)
 *  429 — слишком много заявок с одного адреса
 *  409 — автомобиль занят на выбранные даты
 *  404 — автомобиль не найден
 *  500 — внутренняя ошибка
 */
export async function POST(request: NextRequest) {
  try {
    if (tooManyAttempts(clientKey(request, 'booking'), MAX_BOOKINGS_PER_HOUR, 60 * 60 * 1000)) {
      return NextResponse.json(
        { error: 'Слишком много заявок подряд. Позвоните нам или попробуйте через час.' },
        { status: 429 },
      );
    }

    const json = await request.json().catch(() => null);
    if (!json) {
      return NextResponse.json({ error: 'Некорректное тело запроса' }, { status: 400 });
    }

    const parsed = bookingInputSchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Проверьте заполнение полей', fields: zodErrors(parsed.error) },
        { status: 422 },
      );
    }
    const input = parsed.data;

    const car = await prisma.car.findUnique({
      where: { id: input.carId },
      select: { id: true, brand: true, model: true, pricePerDay: true, discount: true },
    });
    if (!car) {
      return NextResponse.json({ error: 'Автомобиль не найден' }, { status: 404 });
    }

    // ─── Защита от двойного бронирования ───────────────────────────────
    const availability = await checkCarAvailability(car.id, input.startAt, input.endAt);
    if (!availability.available) {
      return NextResponse.json(
        {
          error: availability.reason ?? 'Автомобиль недоступен на выбранные даты',
          conflicts: availability.conflicts.map((c) => ({
            startAt: c.startAt,
            endAt: c.endAt,
          })),
        },
        { status: 409 },
      );
    }

    const price = calculatePrice(input.startAt, input.endAt, car.pricePerDay, car.discount);

    // Уникальный код с защитой от коллизии.
    let code = generateBookingCode();
    for (let attempt = 0; attempt < 5; attempt++) {
      const exists = await prisma.booking.findUnique({ where: { code }, select: { id: true } });
      if (!exists) break;
      code = generateBookingCode();
    }

    const booking = await prisma.booking.create({
      data: {
        code,
        carId: car.id,
        customerName: input.customerName,
        phone: input.phone,
        // Только цифры — по ним клиент находит свои брони в «Мои брони».
        phoneDigits: phoneDigits(input.phone),
        email: input.email.toLowerCase(),
        documentInfo: input.documentInfo,
        comment: input.comment || null,
        startAt: input.startAt,
        endAt: input.endAt,
        days: price.days,
        pricePerDay: price.pricePerDay,
        discount: car.discount,
        totalPrice: price.total,
        status: 'NEW',
        // Язык страницы — на нём клиенту придут уведомления.
        locale: safeLocale(input.locale),
      },
      select: { id: true, code: true, totalPrice: true, days: true, status: true },
    });

    // Письмо с номером заказа: без него клиент потом не найдёт свою бронь.
    // Отправка не блокирует ответ и не может уронить бронирование.
    void sendMail({
      to: input.email,
      subject: `EnRentAuto — заявка ${booking.code}`,
      text: [
        `Здравствуйте, ${input.customerName}!`,
        '',
        `Ваша заявка принята. Номер заказа: ${booking.code}`,
        `Автомобиль: ${car.brand} ${car.model}`,
        `Период: ${fmtBaku(input.startAt)} — ${fmtBaku(input.endAt)}`,
        `Суток: ${price.days}`,
        `Сумма: ${price.total}`,
        '',
        'Сохраните номер заказа — по нему вы найдёте бронь в разделе «Мои брони».',
        'Менеджер свяжется с вами для подтверждения.',
      ].join('\n'),
    });

    // Мгновенное уведомление в Telegram. Паспорт не отправляем: мессенджер —
    // не место для документов, они видны только в админке.
    void sendTelegram(
      [
        `🔔 <b>Новая заявка ${tgEscape(booking.code)}</b>`,
        `🚗 ${tgEscape(`${car.brand} ${car.model}`)}`,
        `👤 ${tgEscape(input.customerName)}`,
        `📞 ${tgEscape(input.phone)}`,
        `📅 ${tgEscape(fmtBaku(input.startAt))} — ${tgEscape(fmtBaku(input.endAt))} (${price.days} сут.)`,
        `💰 ${price.total} ₼`,
        input.comment ? `💬 ${tgEscape(input.comment)}` : '',
        '',
        'https://enrentauto.az/admin/bookings',
      ]
        .filter((line, i, all) => line !== '' || all[i - 1] !== '')
        .join('\n'),
    );

    // Уведомление владельцу на почту. Паспортные данные в письмо не кладём:
    // почта не место для документов — они видны только в админке.
    if (NOTIFY_EMAIL) {
      void sendMail({
        to: NOTIFY_EMAIL,
        subject: `Новая заявка ${booking.code} — ${car.brand} ${car.model}`,
        text: [
          `Новая заявка ${booking.code}`,
          `Клиент: ${input.customerName}, ${input.phone}`,
          `Автомобиль: ${car.brand} ${car.model}`,
          `Период: ${fmtBaku(input.startAt)} — ${fmtBaku(input.endAt)} (${price.days} сут.)`,
          `Сумма: ${price.total}`,
          input.comment ? `Комментарий: ${input.comment}` : '',
          '',
          'Открыть в админке: https://enrentauto.az/admin/bookings',
        ]
          .filter((line, i, all) => line !== '' || all[i - 1] !== '')
          .join('\n'),
      });
    }

    await logAction({
      action: 'BOOKING_CREATE',
      entity: 'Booking',
      entityId: booking.id,
      meta: { code: booking.code, car: `${car.brand} ${car.model}`, total: booking.totalPrice },
    });

    return NextResponse.json({ ok: true, booking }, { status: 201 });
  } catch (error) {
    console.error('[bookings:POST] ошибка:', error);
    return NextResponse.json({ error: 'Внутренняя ошибка сервера' }, { status: 500 });
  }
}
