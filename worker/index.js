// Cloudflare : sert le site statique et relaie /api/* et /_vercel/* vers les fonctions Vercel (api/), qui gardent la base et leurs variables d'environnement.
// shortcut: Vercel voit l'IP de Cloudflare, pas celle du visiteur : l'anti-spam de api/_lib.js est donc partagé entre visiteurs ; porter api/ dans ce Worker si le trafic grandit.
const API = 'https://alexandre-k.vercel.app';

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (!url.pathname.startsWith('/api/') && !url.pathname.startsWith('/_vercel/')) return env.ASSETS.fetch(request); // /_vercel/insights : mesures d'audience Vercel
    try {
      return await fetch(new Request(API + url.pathname + url.search, request), { redirect: 'manual' });
    } catch {
      return Response.json({ error: 'API injoignable' }, { status: 502, headers: { 'Cache-Control': 'no-store' } });
    }
  },
};
