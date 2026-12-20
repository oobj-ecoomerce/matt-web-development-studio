import type { APIRoute } from 'astro';
import { site as biz } from '../config';
export const GET: APIRoute = ({ site }) => {
  const base = import.meta.env.BASE_URL.replace(/\/$/, '');
  const origin = (site ?? new URL('http://localhost:4321')).origin;
  const paths = ['/', '/services/', '/work/', '/about/', '/contact/', ...biz.areas.map(a => `/${a.slug}/`)];
  const urls = paths.map(p => `  <url><loc>${origin}${base}${p}</loc></url>`).join('\n');
  return new Response(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`, { headers: { 'Content-Type': 'application/xml' } });
};
