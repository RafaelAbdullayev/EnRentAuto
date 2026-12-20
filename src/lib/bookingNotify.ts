import { INTL_LOCALE, routing } from '@/i18n/routing';
import { sendTelegram, tgEscape } from '@/lib/telegram';

/**
 * Уведомления о заказе в Telegram: владельцу о каждом событии и клиенту —
 * на языке его заказа, если он сам подключил бота.
 */

/** Показываем время по Баку: сервер живёт по UTC, а клиенты и владелец — нет. */
export function fmtBaku(date: Date, locale = 'ru'): string {
  const tag = INTL_LOCALE[locale as keyof typeof INTL_LOCALE] ?? 'ru-RU';
  return date.toLocaleString(tag, { timeZone: 'Asia/Baku', dateStyle: 'short', timeStyle: 'short' });
}

export function safeLocale(value: string | null | undefined): string {
  return value && (routing.locales as readonly string[]).includes(value) ? value : routing.defaultLocale;
}

export type ClientEvent = 'bound' | 'confirmed' | 'issued' | 'completed' | 'cancelled' | 'reopened';
export type ClientNote = 'already' | 'help' | 'notFound';

interface Vars {
  code: string;
  car: string;
  start: string;
  end: string;
}

type Table = Record<ClientEvent, (v: Vars) => string> & Record<ClientNote, string>;

const TEXT: Record<string, Table> = {
  ru: {
    bound: (v) => `✅ Уведомления подключены.\nЗаказ ${v.code}: ${v.car}.\nМы напишем здесь, когда статус изменится.`,
    confirmed: (v) => `✅ Заказ ${v.code} подтверждён.\n${v.car}\n${v.start} — ${v.end}\nЖдём вас!`,
    issued: (v) => `🚗 Автомобиль по заказу ${v.code} выдан. Приятной поездки!\nВернуть до: ${v.end}`,
    completed: (v) => `🏁 Заказ ${v.code} завершён. Спасибо, что выбрали EnRentAuto!`,
    cancelled: (v) => `❌ Заказ ${v.code} отменён.`,
    reopened: (v) => `↩️ Заказ ${v.code} снова в работе. Менеджер свяжется с вами.`,
    already: 'Этот заказ уже привязан к другому Telegram. Если это ошибка, свяжитесь с нами.',
    help: 'Здравствуйте! Чтобы получать уведомления о заказе, откройте бота по кнопке на странице заказа на сайте.',
    notFound: 'Заказ не найден. Проверьте номер на странице заказа.',
  },
  en: {
    bound: (v) => `✅ Notifications are on.\nOrder ${v.code}: ${v.car}.\nWe will message you here when its status changes.`,
    confirmed: (v) => `✅ Order ${v.code} is confirmed.\n${v.car}\n${v.start} — ${v.end}\nSee you soon!`,
    issued: (v) => `🚗 The car for order ${v.code} has been handed over. Have a great trip!\nReturn by: ${v.end}`,
    completed: (v) => `🏁 Order ${v.code} is complete. Thank you for choosing EnRentAuto!`,
    cancelled: (v) => `❌ Order ${v.code} has been cancelled.`,
    reopened: (v) => `↩️ Order ${v.code} is active again. A manager will contact you.`,
    already: 'This order is already linked to another Telegram account. If this is a mistake, please contact us.',
    help: 'Hello! To get order notifications, open this bot with the button on your order page on the website.',
    notFound: 'Order not found. Please check the number on your order page.',
  },
  az: {
    bound: (v) => `✅ Bildirişlər qoşuldu.\nSifariş ${v.code}: ${v.car}.\nStatus dəyişəndə burada yazacağıq.`,
    confirmed: (v) => `✅ Sifariş ${v.code} təsdiqləndi.\n${v.car}\n${v.start} — ${v.end}\nSizi gözləyirik!`,
    issued: (v) => `🚗 ${v.code} sifarişi üzrə avtomobil təhvil verildi. Xoş yol!\nQaytarma vaxtı: ${v.end}`,
    completed: (v) => `🏁 Sifariş ${v.code} tamamlandı. EnRentAuto-nu seçdiyiniz üçün təşəkkür edirik!`,
    cancelled: (v) => `❌ Sifariş ${v.code} ləğv edildi.`,
    reopened: (v) => `↩️ Sifariş ${v.code} yenidən işdədir. Menecer sizinlə əlaqə saxlayacaq.`,
    already: 'Bu sifariş artıq başqa Telegram hesabına bağlıdır. Səhv olduğunu düşünürsünüzsə, bizimlə əlaqə saxlayın.',
    help: 'Salam! Sifariş bildirişlərini almaq üçün saytda sifariş səhifəsindəki düymə ilə bu bota daxil olun.',
    notFound: 'Sifariş tapılmadı. Sifariş səhifəsindəki nömrəni yoxlayın.',
  },
  tr: {
    bound: (v) => `✅ Bildirimler açıldı.\nSipariş ${v.code}: ${v.car}.\nDurum değiştiğinde buradan yazacağız.`,
    confirmed: (v) => `✅ ${v.code} numaralı sipariş onaylandı.\n${v.car}\n${v.start} — ${v.end}\nSizi bekliyoruz!`,
    issued: (v) => `🚗 ${v.code} numaralı siparişin aracı teslim edildi. İyi yolculuklar!\nİade zamanı: ${v.end}`,
    completed: (v) => `🏁 ${v.code} numaralı sipariş tamamlandı. EnRentAuto'yu seçtiğiniz için teşekkürler!`,
    cancelled: (v) => `❌ ${v.code} numaralı sipariş iptal edildi.`,
    reopened: (v) => `↩️ ${v.code} numaralı sipariş yeniden işleme alındı. Yetkili sizinle iletişime geçecek.`,
    already: 'Bu sipariş zaten başka bir Telegram hesabına bağlı. Hata olduğunu düşünüyorsanız bizimle iletişime geçin.',
    help: 'Merhaba! Sipariş bildirimlerini almak için sitedeki sipariş sayfasında bulunan düğmeyle bu bota girin.',
    notFound: 'Sipariş bulunamadı. Sipariş sayfasındaki numarayı kontrol edin.',
  },
  ar: {
    bound: (v) => `✅ تم تفعيل الإشعارات.\nالطلب ${v.code}: ${v.car}.\nسنراسلكم هنا عند تغيّر حالة الطلب.`,
    confirmed: (v) => `✅ تم تأكيد الطلب ${v.code}.\n${v.car}\n${v.start} — ${v.end}\nنتطلع لرؤيتكم!`,
    issued: (v) => `🚗 تم تسليم السيارة للطلب ${v.code}. رحلة سعيدة!\nموعد الإرجاع: ${v.end}`,
    completed: (v) => `🏁 اكتمل الطلب ${v.code}. شكرًا لاختياركم EnRentAuto!`,
    cancelled: (v) => `❌ تم إلغاء الطلب ${v.code}.`,
    reopened: (v) => `↩️ الطلب ${v.code} قيد المعالجة من جديد. سيتواصل معكم أحد المديرين.`,
    already: 'هذا الطلب مرتبط بحساب تيليجرام آخر. إذا كان ذلك خطأً فتواصلوا معنا.',
    help: 'مرحبًا! لتلقي إشعارات الطلب افتحوا هذا البوت عبر الزر الموجود في صفحة الطلب على الموقع.',
    notFound: 'الطلب غير موجود. تحققوا من الرقم في صفحة الطلب.',
  },
  zh: {
    bound: (v) => `✅ 通知已开启。\n订单 ${v.code}：${v.car}。\n订单状态变化时我们会在此通知您。`,
    confirmed: (v) => `✅ 订单 ${v.code} 已确认。\n${v.car}\n${v.start} — ${v.end}\n期待您的光临！`,
    issued: (v) => `🚗 订单 ${v.code} 的车辆已交付。祝您旅途愉快！\n还车时间：${v.end}`,
    completed: (v) => `🏁 订单 ${v.code} 已完成。感谢您选择 EnRentAuto！`,
    cancelled: (v) => `❌ 订单 ${v.code} 已取消。`,
    reopened: (v) => `↩️ 订单 ${v.code} 已重新处理，经理将与您联系。`,
    already: '该订单已绑定其他 Telegram 账号。如有误，请联系我们。',
    help: '您好！如需接收订单通知，请通过网站订单页面上的按钮打开本机器人。',
    notFound: '未找到订单，请核对订单页面上的编号。',
  },
};

/** Сообщение клиенту о событии с заказом (HTML для Telegram). */
export function clientMessage(
  event: ClientEvent,
  locale: string,
  b: { code: string; startAt: Date; endAt: Date; car: { brand: string; model: string } },
): string {
  const loc = safeLocale(locale);
  return TEXT[loc][event]({
    code: tgEscape(b.code),
    car: tgEscape(`${b.car.brand} ${b.car.model}`),
    start: tgEscape(fmtBaku(b.startAt, loc)),
    end: tgEscape(fmtBaku(b.endAt, loc)),
  });
}

/** Короткие ответы бота (справка, «уже привязан», «не найден»). */
export function noteMessage(note: ClientNote, locale: string): string {
  return TEXT[safeLocale(locale)][note];
}

/** Какое действие администратора → какое событие видит клиент. */
const ACTION_TO_EVENT: Record<string, ClientEvent | undefined> = {
  confirm: 'confirmed',
  issue: 'issued',
  return: 'completed',
  complete: 'completed',
  cancel: 'cancelled',
  reopen: 'reopened',
};

export interface NotifyBooking {
  code: string;
  customerName: string;
  phone: string;
  startAt: Date;
  endAt: Date;
  locale: string;
  telegramChatId: string | null;
  totalPrice: number;
  finalPrice: number | null;
  status: string;
  car: { brand: string; model: string };
}

const ACTION_RU: Record<string, string> = {
  confirm: '✅ подтверждён',
  issue: '🚗 машина выдана',
  return: '🏁 машина принята',
  complete: '🏁 завершён',
  cancel: '❌ отменён',
  reopen: '↩️ возвращён в работу',
  test: '🧪 помечен тестовым',
  untest: '📊 возвращён в отчёты',
};

/**
 * Сообщает о действии администратора: владельцу — всегда, клиенту — если он
 * подключил Telegram и действие для него осмысленно. Ничего не бросает.
 */
export async function notifyBookingAction(
  action: string,
  booking: NotifyBooking,
  actor: string,
  extra?: string,
): Promise<void> {
  try {
    const car = tgEscape(`${booking.car.brand} ${booking.car.model}`);
    const amount = booking.finalPrice ?? booking.totalPrice;
    const owner = [
      `<b>Заказ ${tgEscape(booking.code)}: ${ACTION_RU[action] ?? tgEscape(action)}</b>`,
      `🚗 ${car}`,
      `👤 ${tgEscape(booking.customerName)}, ${tgEscape(booking.phone)}`,
      `📅 ${tgEscape(fmtBaku(booking.startAt))} — ${tgEscape(fmtBaku(booking.endAt))}`,
      `💰 ${amount} ₼`,
      extra ? tgEscape(extra) : '',
      `✍️ ${tgEscape(actor)}`,
    ]
      .filter(Boolean)
      .join('\n');
    await sendTelegram(owner);

    const event = ACTION_TO_EVENT[action];
    if (event && booking.telegramChatId) {
      await sendTelegram(clientMessage(event, booking.locale, booking), booking.telegramChatId);
    }
  } catch (error) {
    console.error('[notify] ошибка уведомления:', error instanceof Error ? error.message : error);
  }
}
