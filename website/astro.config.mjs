import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';
import fs from 'node:fs';

// while every blog post is still a draft, the blog page says "coming soon" — keep it out of search until there's something to read
const blogDir = './src/content/blog';
const blogIsLive = fs.existsSync(blogDir) && fs.readdirSync(blogDir).some((f) => f.endsWith('.md') && !/^draft:\s*true/m.test(fs.readFileSync(`${blogDir}/${f}`, 'utf8')));

export default defineConfig({
  site: 'https://ojiugo.club',
  trailingSlash: 'ignore',
  integrations: [
    // sitemap.xml for search engines — leaves out pages that shouldn't show up in search results
    sitemap({ filter: (page) => (blogIsLive || !/\/blog\/?$/.test(page)) && !/\/(auth|waitlist\/success|contact\/sent|admin|shop|leaderboard)\b/.test(page) }),
  ],
});
