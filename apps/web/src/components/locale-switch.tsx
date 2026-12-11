'use client';

import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { LOCALE_COOKIE, locales, type AppLocale } from '@/i18n/locales';

const SHORT: Record<AppLocale, string> = { en: 'EN', 'pt-BR': 'PT' };

/** Fixed language switch: stores the choice in a cookie and re-renders. */
export function LocaleSwitch() {
  const current = useLocale();
  const router = useRouter();
  const t = useTranslations('nav');

  function choose(locale: AppLocale) {
    document.cookie = `${LOCALE_COOKIE}=${locale}; path=/; max-age=31536000; samesite=lax`;
    router.refresh();
  }

  return (
    <div
      role="group"
      aria-label={t('language')}
      className="fixed bottom-3 right-3 z-50 flex overflow-hidden rounded-folha border border-aco/30 bg-loza text-xs shadow-folha"
    >
      {locales.map((locale) => (
        <button
          key={locale}
          type="button"
          lang={locale}
          aria-pressed={current === locale}
          onClick={() => choose(locale)}
          className={`min-h-9 px-3 font-medium ${current === locale ? 'bg-tinta text-loza' : 'text-tinta hover:bg-azulejo'}`}
        >
          {SHORT[locale]}
        </button>
      ))}
    </div>
  );
}
