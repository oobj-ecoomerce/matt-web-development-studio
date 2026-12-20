import { defineConfig } from 'astro/config';

// GitHub Pages: SITE and BASE are set by the deploy workflow.
// Locally they fall back to the dev server root.
export default defineConfig({
  site: process.env.SITE || 'http://localhost:4321',
  base: process.env.BASE || '/',
});
