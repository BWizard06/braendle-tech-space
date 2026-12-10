import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';

// Canonical URLs, OG tags and the sitemap are built from `site`.
export default defineConfig({
  site: 'https://braendle.tech',
  trailingSlash: 'always',
  integrations: [sitemap({ filter: (page) => new URL(page).pathname !== '/', i18n: { defaultLocale: 'de', locales: { de: 'de-CH', en: 'en' } } })],
  prefetch: { prefetchAll: true, defaultStrategy: 'hover' },
  build: { inlineStylesheets: 'auto' },
});
