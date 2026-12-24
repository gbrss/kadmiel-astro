# Kadmiel — Desarrollo Web con Astro

Sitio web de **Kadmiel** (kadmiel.cl), una landing page de una sola página que presenta los servicios de desarrollo web ultrarrápido con [Astro](https://astro.build), explica sus ventajas frente a WordPress y permite al visitante estimar el costo de su proyecto con una calculadora interactiva.

![Astro](https://img.shields.io/badge/Astro-4.x-BC52EE?logo=astro&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-3.4-06B6D4?logo=tailwindcss&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5.5-3178C6?logo=typescript&logoColor=white)

---

## Tabla de contenidos

- [Características](#características)
- [Stack tecnológico](#stack-tecnológico)
- [Estructura del proyecto](#estructura-del-proyecto)
- [Requisitos previos](#requisitos-previos)
- [Instalación y uso](#instalación-y-uso)
- [Scripts disponibles](#scripts-disponibles)
- [Secciones de la página](#secciones-de-la-página)
- [Personalización](#personalización)
- [Despliegue](#despliegue)
- [Notas técnicas y mejoras pendientes](#notas-técnicas-y-mejoras-pendientes)

---

## Características

- **Landing de una sola página** con navegación por anclas (`#ventajas`, `#comparativa`, `#cotizador`) y scroll suave.
- **Hero con slider** de mensajes clave (velocidad, SEO, seguridad), con navegación manual y rotación automática cada 5 segundos.
- **Tarjeta de métricas PageSpeed** (rendimiento, FCP, LCP, TBT, CLS) como elemento de prueba social.
- **Sección de ventajas de Astro**: cero JS por defecto, arquitectura de islas, optimización de build y SEO.
- **Tabla comparativa** WordPress tradicional vs Kadmiel + Astro (tiempo de carga, Core Web Vitals, peso de página, seguridad).
- **Calculadora de cotización** en CLP con tipo de proyecto y módulos adicionales.
- **Botón flotante de WhatsApp** con mensaje precargado y animación de pulso.
- **Diseño oscuro** con acentos violeta / cian, tipografía Plus Jakarta Sans y layout responsive.
- **SEO básico**: `lang="es"`, meta description configurable por página y título por página.

## Stack tecnológico

| Área | Tecnología |
| --- | --- |
| Framework | Astro `^4.15` |
| Estilos | Tailwind CSS `^3.4` mediante `@astrojs/tailwind` |
| Lenguaje | TypeScript `^5.5` (`astro/tsconfigs/strict`) |
| Validación | `@astrojs/check` (se ejecuta en cada `build`) |
| Tipografía | Plus Jakarta Sans (Google Fonts) |
| Interactividad | JavaScript/TypeScript nativo en etiquetas `<script>` de cada componente |

Dependencias instaladas actualmente pero **aún no utilizadas** en el código: `react`, `react-dom`, `framer-motion`, `lucide-react`, `clsx` y `tailwind-merge` (ver [Notas técnicas](#notas-técnicas-y-mejoras-pendientes)).

## Estructura del proyecto

```text
kadmiel-astro/
├── astro.config.mjs          # Configuración de Astro (integración de Tailwind)
├── tailwind.config.mjs       # Tema de Tailwind y paleta de marca "kadmiel"
├── tsconfig.json             # TypeScript en modo estricto
├── package.json
└── src/
    ├── env.d.ts
    ├── layouts/
    │   └── Layout.astro      # HTML base: <head>, SEO, fuente, estilos globales
    ├── pages/
    │   └── index.astro       # Página única que compone todas las secciones
    └── components/
        ├── Navbar.astro          # Cabecera fija con logo, links y CTA
        ├── HeroSlider.astro      # Hero + slider + tarjeta PageSpeed
        ├── Features.astro        # Cuatro ventajas de Astro (datos en un arreglo)
        ├── ComparisonTable.astro # Tabla WordPress vs Astro
        ├── Calculator.astro      # Cotizador interactivo
        ├── WhatsAppButton.astro  # Botón flotante de contacto
        └── Footer.astro          # Pie de página con links y copyright
```

## Requisitos previos

- **Node.js** 18.17.1 o superior (o 20.3+), requerido por Astro 4.
- **npm** (el repo incluye `package-lock.json`).

## Instalación y uso

```bash
# 1. Clonar el repositorio
git clone https://github.com/gbrss/kadmiel-astro.git
cd kadmiel-astro

# 2. Instalar dependencias
npm install

# 3. Levantar el servidor de desarrollo
npm run dev
```

El sitio queda disponible en `http://localhost:4321`.

Para generar la versión de producción y probarla localmente:

```bash
npm run build     # chequea tipos con astro check y compila a /dist
npm run preview   # sirve el contenido de /dist
```

## Scripts disponibles

| Comando | Descripción |
| --- | --- |
| `npm run dev` | Servidor de desarrollo con recarga en caliente. |
| `npm start` | Alias de `npm run dev`. |
| `npm run build` | Ejecuta `astro check` y luego `astro build`; la salida queda en `dist/`. |
| `npm run preview` | Sirve localmente el build de producción. |
| `npm run astro` | Acceso directo a la CLI de Astro (`astro add`, `astro check`, etc.). |

## Pruebas

```bash
npm run build
npm test
```

Revisan la copia local: portada sin errores, imágenes, celular sin scroll horizontal, vista previa de WhatsApp y el engranaje del panel. No llaman a `/api` ni a servicios externos. La primera vez puede hacer falta `npx playwright install chromium`. GitHub Actions las ejecuta en cada PR y en cada push a `main`.

## Secciones de la página

El orden de render está definido en `src/pages/index.astro`:

1. **Navbar** — cabecera fija con blur, logo `KADMIEL.cl`, links a las secciones y botón "Cotizar Sitio".
2. **HeroSlider** — título principal, slider de tres mensajes (⚡ velocidad, 🎯 SEO, 🔒 seguridad) y tarjeta con puntajes de PageSpeed. El slider usa un `<script>` con botones anterior/siguiente y un `setInterval` de 5 s.
3. **Features** (`#ventajas`) — cuatro tarjetas generadas desde el arreglo `advantages`: Zero JS por defecto, Arquitectura de islas, Optimización de build y SEO orgánico.
4. **ComparisonTable** (`#comparativa`) — tabla responsive con scroll horizontal en móvil.
5. **Calculator** (`#cotizador`) — cotizador descrito abajo.
6. **WhatsAppButton** — botón flotante fijo en la esquina inferior derecha.
7. **Footer** — links de navegación y aviso de derechos reservados.

### Calculadora de cotización

| Tipo de proyecto | Precio base (CLP) |
| --- | --- |
| Landing Page | $150.000 |
| Sitio Corporativo | $250.000 |
| Catálogo / Tienda | $350.000 |

| Módulo adicional | Precio (CLP) |
| --- | --- |
| Chatbot de WhatsApp o IA | + $60.000 |
| Optimización Google Business | + $80.000 |

El total se recalcula en el navegador al cambiar el tipo de proyecto o marcar módulos, y se formatea con `toLocaleString('es-CL')`. Actualmente el botón "Solicitar esta Cotización" solo muestra un `alert` de agradecimiento.

## Personalización

**Paleta de marca.** Definida en `tailwind.config.mjs` bajo `theme.extend.colors.kadmiel`:

| Token | Color | Uso |
| --- | --- | --- |
| `kadmiel-bg` | `#090d16` | Fondo principal |
| `kadmiel-card` | `#111827` | Tarjetas |
| `kadmiel-accent` | `#8b5cf6` | Acento violeta |
| `kadmiel-cyan` | `#06b6d4` | Acento cian |
| `kadmiel-gold` | `#f59e0b` | Acento dorado |

**Precios de la calculadora.** Editar los atributos `data-price` de los botones `.type-btn` y los `value` de los checkboxes `.mod-check` en `src/components/Calculator.astro`. Si cambias el precio de la opción activa por defecto, actualiza también el texto inicial de `#total-price` y la variable `basePrice` del script.

**WhatsApp.** En `src/components/WhatsAppButton.astro` se configuran las constantes `phone` (número en formato internacional) y `message` (texto precargado).

**Textos y SEO.** El título y la descripción por defecto se definen en `src/layouts/Layout.astro` y en `src/pages/index.astro`. Las ventajas se editan en el arreglo `advantages` de `src/components/Features.astro`.

**Favicon.** El layout referencia `/favicon.svg`; agrega el archivo en `public/favicon.svg`.

## Despliegue

El resultado de `npm run build` es un sitio **100 % estático** en `dist/`, por lo que se puede publicar en cualquier hosting estático (Cloudflare Pages, Netlify, Vercel, GitHub Pages, etc.):

- **Comando de build:** `npm run build`
- **Directorio de salida:** `dist`
- **Versión de Node:** 18.17.1+ / 20.3+

Si el sitio se publica bajo un dominio propio (por ejemplo `kadmiel.cl`), conviene agregar la opción `site` en `astro.config.mjs` para generar URLs canónicas y un sitemap correctos.

## Notas técnicas y mejoras pendientes

Observaciones detectadas al revisar el código, útiles como lista de tareas:

- **Valor inicial de la calculadora inconsistente.** La interfaz muestra `$150.000 CLP` (Landing Page seleccionada), pero la variable `basePrice` del script parte en `250000`. Si el visitante marca un módulo antes de elegir un tipo de proyecto, el total sale calculado sobre $250.000. Solución: iniciar `basePrice` en `150000`.
- **Falta `public/favicon.svg`.** El layout lo referencia, pero la carpeta `public/` no existe en el repo.
- **Dependencias sin uso.** `react`, `react-dom`, `framer-motion`, `lucide-react`, `clsx` y `tailwind-merge` están en `package.json`, pero no existe la integración `@astrojs/react` ni componentes React. Se pueden quitar para aligerar la instalación, o adoptarlas formalmente si se planean islas interactivas.
- **Envío de cotización sin backend.** El botón de solicitar cotización solo dispara un `alert`. Se puede conectar a un formulario (Formspree, Resend, función serverless) o redirigir a WhatsApp con el resumen de la cotización.
- **Métricas de marketing hardcodeadas.** Los puntajes de PageSpeed y las cifras de la tabla comparativa son texto fijo; conviene validarlos con mediciones reales del sitio publicado antes de usarlos como promesa comercial.
- **Sin `site` ni sitemap.** No hay `site` en `astro.config.mjs` ni `@astrojs/sitemap`; recomendable para SEO.
- **Accesibilidad.** Los botones del slider (anterior/siguiente) no tienen `aria-label`.
- **README anterior.** El archivo original contenía solo el título y estaba guardado en UTF-16; este reemplaza ese contenido (guárdalo como UTF-8).

---

© 2026 Kadmiel — Todos los derechos reservados.

## Centro de desarrollo (`/admin/desarrollo`)

Estado de cada proyecto (sitio en línea, pruebas, últimos cambios) y lo que espera una decisión:

- **Analizar y sugerir mejoras**: el agente deja sugerencias (issues con la etiqueta `agente`).
- **Hacer esta mejora / Editar**: envía la sugerencia al agente, con la instrucción ajustada si hace falta. El resultado llega como PR.
- **Aprobar / Editar / Descartar** un PR: mezclarlo, pedir un cambio en la misma rama o cerrarlo con un motivo.
- **Antes y después**: muestra las capturas del PR (rama `agente/capturas-*`, archivos `antes-…` y `despues-…`) a través de `functions/api/admin/dev-captura.ts`.
- **Refresco automático**: cada 30 s lo que tiene al agente trabajando, cada minuto la ficha abierta, cada 10 minutos todo y al volver a la pestaña.

Un encargo termina cuando la línea `Encargo: <código>` aparece en el PR o issue. Consulta: `functions/api/admin/dev.ts`. Acciones: `functions/api/admin/dev-accion.ts`.

Para activarlo:

1. Aplicar `migrations/0005_desarrollo.sql` y `migrations/0006_encargos.sql` en la base D1 del panel.
2. `GITHUB_TOKEN` (secreto en Cloudflare): token *fine-grained* con lectura de Actions y lectura/escritura de Contents, Issues, Pull requests y Workflows.
3. `AGENTE_TOKEN` (secreto en Cloudflare): token del disparador **API** de la tarea "Encargos del panel (API)" en claude.ai/code/routines.
