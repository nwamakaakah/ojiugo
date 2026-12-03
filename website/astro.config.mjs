import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';

export default defineConfig({
  site: 'https://ojiugo.club',
  trailingSlash: 'ignore',
  integrations: [
    // sitemap.xml for search engines — leaves out pages that shouldn't show up in search results
    sitemap({ filter: (page) => !/\/(auth|waitlist\/success|contact\/sent|admin)\b/.test(page) }),
  ],
});
