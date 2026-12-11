/**
 * Locale for `Intl` formatting in client components: whatever the server put
 * on `<html lang>` (cookie-selected, English by default).
 */
export function appLocale(): string {
  if (typeof document === 'undefined') return 'en';
  return document.documentElement.lang || 'en';
}
