import { cookies } from 'next/headers';
import { getRequestConfig } from 'next-intl/server';
import { defaultLocale, isLocale, LOCALE_COOKIE, type AppLocale } from './locales';

/**
 * i18n config (NFR-08). English is the default; pt-BR is an explicit choice
 * made through the language switcher, which stores it in the `NEXT_LOCALE`
 * cookie. The static public demo export has no server to read cookies, so it
 * is always English.
 */
export default getRequestConfig(async () => {
  let locale: AppLocale = defaultLocale;
  if (process.env.NEXT_PUBLIC_OPS_DEMO !== 'true') {
    const saved = (await cookies()).get(LOCALE_COOKIE)?.value;
    if (isLocale(saved)) locale = saved;
  }
  return {
    locale,
    messages: (await import(`../../messages/${locale}.json`)).default,
  };
});
