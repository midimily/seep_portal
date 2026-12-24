// Cloudflare Pages runs this only on the old reader entry, never on the guide or app.
import { destination } from '../../public/dreams/nightly.js';

export async function onRequest({request, next}) {
  if (!['GET', 'HEAD'].includes(request.method)) return next();
  const url = new URL(request.url);
  if (!['/dreams', '/dreams/', '/dreams/index.html'].includes(url.pathname)) return next();
  const target = destination(url.searchParams);
  if (!target) return next();
  return new Response(null, {status: 308, headers: {
    'Location': target, 'Referrer-Policy': 'no-referrer', 'Cache-Control': 'no-store'
  }});
}
