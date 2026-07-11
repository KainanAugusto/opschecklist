import { getRequestConfig } from 'next-intl/server';

/**
 * Config de i18n (NFR-08). No scaffold usamos locale padrão pt-BR; o roteamento
 * por locale ([locale] + middleware) entra com a primeira story de web (E09).
 * O que importa desde já: 100% das strings externalizadas em messages/*.json.
 */
export const locales = ['pt-BR', 'en'] as const;
export const defaultLocale = 'pt-BR';

export default getRequestConfig(async () => {
  const locale = defaultLocale;
  return {
    locale,
    messages: (await import(`../../messages/${locale}.json`)).default,
  };
});
