// Cloudflare Access protege kadmiel.cl/admin*, no el "www": sin esta redirección el panel carga sin sesión.
export const onRequest = async ({ request, next }: { request: Request; next: () => Promise<Response> }) => {
  const url = new URL(request.url);
  if (!url.hostname.startsWith('www.')) return next();
  url.hostname = url.hostname.slice(4);
  return Response.redirect(url.toString(), 302);
};
