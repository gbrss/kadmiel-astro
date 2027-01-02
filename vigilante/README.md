# Vigilante

Worker `kadmiel-vigilante`. Revisa las webs del Centro de desarrollo y del panel de clientes, guarda el estado en D1 (`watch`, `watch_events`) y avisa por correo solo cuando una se cae o vuelve.

- **Frecuencia:** cron `*/5 * * * *` con las webs repartidas en 3 grupos; cada web se revisa cada 15 minutos.
- **Falsas alarmas:** una falla se confirma 20 segundos después. Si falla todo un grupo, primero se comprueba la red.
- **Suspendidas:** no se revisan. Una web que nunca ha respondido aparece en el panel, pero no genera correos.
- **Bindings:** `DB` (D1 `kadmiel-admin`), `CORREO` (`send_email`), `AVISAR_A` (destino verificado en Email Routing; lo pone el dueño en Cloudflare, no va en el repositorio). Al subir una versión nueva hay que conservar las variables (`keep_bindings`).
- **Opción de compatibilidad:** `global_fetch_strictly_public`, para poder revisar otros `*.workers.dev` de la cuenta.

No se publica con el sitio: un cambio en esta carpeta se sube aparte, empaquetado en un solo archivo con `npx esbuild vigilante/worker.js --bundle --format=esm --external:cloudflare:email`.
