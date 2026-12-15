/**
 * GET /api/aurora
 *
 * Devuelve la última versión publicada de AuroraStudio (lee version.json del bucket R2 público)
 * para que la página /AuroraStudio muestre versión, notas y enlace de descarga sin tocar el sitio.
 */

const SOURCE = 'https://pub-6a5786ca1e15462fabd8fc170755d864.r2.dev/version.json';
const HOST = 'https://pub-6a5786ca1e15462fabd8fc170755d864.r2.dev/';

export const onRequestGet = async (): Promise<Response> => {
  try {
    const r = await fetch(SOURCE, { cf: { cacheTtl: 60, cacheEverything: true } } as RequestInit);
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const j = (await r.json()) as { versionCode?: number; versionName?: string; url?: string; notes?: string };
    if (typeof j.url !== 'string' || !j.url.startsWith(HOST)) throw new Error('url');
    return new Response(
      JSON.stringify({
        versionCode: Number(j.versionCode) || 0,
        versionName: String(j.versionName || ''),
        url: j.url,
        notes: String(j.notes || '').slice(0, 500),
      }),
      { headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'public, max-age=60', 'X-Robots-Tag': 'noindex' } },
    );
  } catch {
    return new Response(JSON.stringify({ error: 'unavailable' }), {
      status: 502,
      headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
    });
  }
};
