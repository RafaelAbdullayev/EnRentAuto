import type { Metadata, Viewport } from 'next';
import { notFound } from 'next/navigation';
import { hasLocale, NextIntlClientProvider } from 'next-intl';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import '../globals.css';
import { PresenceTracker } from '@/components/PresenceTracker';
import { BackgroundMusicMount } from '@/components/BackgroundMusicMount';
import { routing, isRtl } from '@/i18n/routing';
import { getLogoScale, getNewYearMode } from '@/lib/settings';
import { NewYearDecor } from '@/components/NewYearDecor';
import { Snowfall } from '@/components/Snowfall';
import { JsonLd } from '@/components/JsonLd';
import { OG_LOCALE, SITE_URL, localePath, pageAlternates } from '@/lib/seo';

/** Пререндерим все языки статически. */
export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'meta' });

  return {
    metadataBase: new URL(SITE_URL),
    title: { default: t('title'), template: '%s · EnRentAuto' },
    description: t('description'),
    applicationName: 'EnRentAuto',
    alternates: pageAlternates(locale),
    openGraph: {
      title: t('title'),
      description: t('description'),
      type: 'website',
      siteName: 'EnRentAuto',
      locale: OG_LOCALE[locale] ?? 'ru_RU',
      url: localePath(locale),
    },
    twitter: { card: 'summary_large_image', title: t('title'), description: t('description') },
    robots: { index: true, follow: true, googleBot: { 'max-image-preview': 'large', 'max-snippet': -1 } },
  };
}

export const viewport: Viewport = {
  themeColor: '#050506',
  width: 'device-width',
  initialScale: 1,
  // Страница занимает весь экран, включая область «чёлки»;
  // отступы под неё расставлены в globals.css через env(safe-area-inset-*).
  viewportFit: 'cover',
};

export default async function LocaleLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();

  // Включает статический рендеринг для этой локали.
  setRequestLocale(locale);

  // Размер логотипа из админки. Значение кэшируется, поэтому страницы
  // остаются статическими; кэш сбрасывается при сохранении нового размера.
  const [logoScale, newYearMode] = await Promise.all([getLogoScale(), getNewYearMode()]);
  const f = await getTranslations({ locale, namespace: 'footer' });
  const m = await getTranslations({ locale, namespace: 'meta' });

  return (
    <html
      lang={locale}
      dir={isRtl(locale) ? 'rtl' : 'ltr'}
      suppressHydrationWarning
      style={{ '--logo-scale': String(logoScale / 100) } as React.CSSProperties}
    >
      <body>
        <NextIntlClientProvider>
          {children}
          {/* Пинг присутствия для модуля «Онлайн сейчас» */}
          <PresenceTracker />
          {/*
            Музыка живёт именно здесь, в общем каркасе: при переходе по сайту
            каркас не пересоздаётся, и звук не обрывается. В подвале элемент
            умирал вместе со страницей, и мелодия начиналась заново.
          */}
          <BackgroundMusicMount />
          {/* Временное новогоднее оформление: режим из админки. */}
          <NewYearDecor mode={newYearMode} />
          <Snowfall />
          {/* Карточка компании для поисковиков: имя, адрес, телефон, график. */}
          <JsonLd
            data={{
              '@context': 'https://schema.org',
              '@type': 'AutoRental',
              '@id': `${SITE_URL}/#business`,
              name: 'EnRentAuto',
              description: m('description'),
              url: `${SITE_URL}${localePath(locale)}`,
              telephone: f('phone'),
              email: f('email'),
              image: `${SITE_URL}/icon`,
              priceRange: '₼₼',
              currenciesAccepted: 'AZN',
              openingHours: 'Mo-Su 00:00-23:59',
              address: {
                '@type': 'PostalAddress',
                streetAddress: f('address'),
                addressLocality: 'Baku',
                addressCountry: 'AZ',
              },
              hasMap: f('mapUrl'),
              areaServed: { '@type': 'City', name: 'Baku' },
            }}
          />
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
