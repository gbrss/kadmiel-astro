#!/usr/bin/env node
// Suspende o reactiva un sitio de cliente con una Redirect Rule (302) en su zona de Cloudflare.
// Uso:  CF_API_TOKEN=xxx node tools/suspender.mjs <dominio.cl> on|off|status
// Token: permisos Zone:Read + Single Redirect (Zone Rulesets) Edit sobre las zonas de clientes.
const [domain, action] = process.argv.slice(2);
const token = process.env.CF_API_TOKEN;
if (!token || !domain || !['on', 'off', 'status'].includes(action)) {
  console.error('Uso: CF_API_TOKEN=xxx node tools/suspender.mjs <dominio.cl> on|off|status');
  process.exit(1);
}
if (!/^([a-z0-9-]{1,63}\.)+[a-z]{2,24}$/i.test(domain)) { console.error('Dominio inválido'); process.exit(1); }
const d = domain.toLowerCase().replace(/^www\./, '');
const REF = 'kadmiel-suspension';
const api = async (method, path, body) => {
  const r = await fetch('https://api.cloudflare.com/client/v4' + path, {
    method, headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const j = await r.json();
  if (!j.success && r.status !== 404) throw new Error(JSON.stringify(j.errors));
  return { status: r.status, result: j.result };
};

const zones = await api('GET', `/zones?name=${d}`);
const zone = zones.result?.[0];
if (!zone) { console.error(`No encontré la zona ${d} en tu cuenta de Cloudflare.`); process.exit(1); }

const phase = `/zones/${zone.id}/rulesets/phases/http_request_dynamic_redirect/entrypoint`;
const cur = await api('GET', phase);
const rules = (cur.status === 404 ? [] : cur.result.rules || []);
const mine = rules.find((r) => r.ref === REF);

if (action === 'status') { console.log(`${d}: ${mine?.enabled ? 'SUSPENDIDO' : 'activo'}`); process.exit(0); }

const others = rules.filter((r) => r.ref !== REF);
const next = action === 'on'
  ? [{
      ref: REF,
      description: 'Kadmiel: sitio suspendido por falta de renovación',
      expression: `(http.host eq "${d}" or http.host eq "www.${d}")`,
      action: 'redirect',
      action_parameters: { from_value: {
        status_code: 302, preserve_query_string: false,
        target_url: { value: `https://kadmiel.cl/suspendido?d=${d}` },
      } },
    }, ...others]
  : others;

await api('PUT', phase, { rules: next });
console.log(`${d}: ${action === 'on' ? 'SUSPENDIDO → https://kadmiel.cl/suspendido?d=' + d : 'reactivado'}`);
