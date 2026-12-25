import createNextIntlPlugin from 'next-intl/plugin';

// Плагин подключает src/i18n/request.ts как источник словарей.
const withNextIntl = createNextIntlPlugin('./src/i18n/request.ts');

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Не сообщаем «X-Powered-By: Next.js»: версия помогает подбирать эксплойты.
  poweredByHeader: false,
  // Фото хранятся локально и отдаются роутом /uploads/[...path] — внешние домены не нужны.
  images: { remotePatterns: [] },
  experimental: {
    // Разрешаем server actions большого размера (загрузка фото).
    serverActions: { bodySizeLimit: '12mb' },
  },

  /**
   * Заголовки безопасности.
   *
   * Браузер сам по себе ничего не запрещает: без этих заголовков чужой сайт
   * может открыть нашу админку в невидимом кадре поверх своей страницы и
   * ловить нажатия (clickjacking), а браузер — угадывать тип файла вопреки
   * тому, что отдал сервер.
   *
   * Про Content-Security-Policy отдельно: он включён в режиме наблюдения
   * (Report-Only). В этом режиме браузер ничего не блокирует, а лишь пишет
   * нарушения в консоль разработчика. Включать его сразу боевым нельзя:
   * ошибка в правилах молча ломает карты, картинки или вход, и заметит это
   * не разработчик, а посетитель. Понаблюдайте несколько дней, и если
   * консоль чиста — переименуйте заголовок, убрав «-Report-Only».
   */
  async headers() {
    const csp = [
      "default-src 'self'",
      // Next.js вставляет встроенные скрипты для гидратации страницы.
      "script-src 'self' 'unsafe-inline'",
      // Tailwind и инлайновые стили компонентов.
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: blob: https:",
      "media-src 'self' blob:",
      "font-src 'self' data:",
      "connect-src 'self'",
      // Карта офиса в подвале: кадры Google и Яндекса.
      'frame-src https://www.google.com https://maps.google.com https://yandex.com https://yandex.ru',
      // Нас самих в чужой кадр не пускаем — это и есть защита от clickjacking.
      "frame-ancestors 'self'",
      "base-uri 'self'",
      "form-action 'self'",
      "object-src 'none'",
    ].join('; ');

    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          {
            key: 'Permissions-Policy',
            value: 'camera=(), microphone=(), geolocation=(), payment=()',
          },
          {
            key: 'Strict-Transport-Security',
            value: 'max-age=31536000; includeSubDomains',
          },
          { key: 'Content-Security-Policy-Report-Only', value: csp },
        ],
      },
      {
        // Админку не должен индексировать ни один поисковик.
        source: '/:locale/admin/:path*',
        headers: [{ key: 'X-Robots-Tag', value: 'noindex, nofollow' }],
      },
    ];
  },
};

export default withNextIntl(nextConfig);
