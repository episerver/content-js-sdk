/**
 * The locale a page is shown in. A fallback page keeps the locale it was written in, so the
 * requested one comes first.
 */
export const pageLocale = (content: any): string =>
  content?._metadata?.fallbackForLocale ?? content?._metadata?.locale ?? 'en';

/**
 * The URL prefix of the locale's pages: `/de` on a site with several locales, and nothing on a
 * site with one, whose URLs carry no locale.
 */
export const localePrefix = (currentPath: string, locale: string): string =>
  currentPath.toLowerCase().startsWith(`/${locale.toLowerCase()}/`) ? `/${locale}` : '';
