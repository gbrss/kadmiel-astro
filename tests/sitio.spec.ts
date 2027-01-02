import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { SAMPLE_DATA } from '../src/data/testimonials';

const PUBLICAS = ['/', '/software-libre', '/VistaViva', '/productos', '/AuroraLab', '/KaraSonic', '/Cooperium', '/Puzzlaria', '/AuroraStudio', '/suspendido'];
const COMPARTIBLES = ['/', '/software-libre', '/VistaViva', '/productos', '/AuroraLab', '/KaraSonic', '/Cooperium', '/Puzzlaria', '/AuroraStudio'];

// Nada sale de la copia local: ni servicios externos ni las funciones /api (no existen en la
// vista previa y así ninguna prueba puede enviar un formulario).
test.beforeEach(async ({ page, baseURL }) => {
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url());
    const local = url.origin === new URL(baseURL!).origin;
    if (local && !url.pathname.startsWith('/api/')) return route.continue();
    return route.fulfill({ status: 204, body: '' });
  });
});

// Baja por toda la página para que se dibujen las secciones diferidas.
async function recorrer(page: Page) {
  await page.evaluate(async () => {
    for (let y = 0; y <= document.body.scrollHeight; y += 400) {
      window.scrollTo({ top: y, behavior: 'instant' });
      await new Promise((r) => setTimeout(r, 30));
    }
  });
}

test('la portada carga sin errores', async ({ page }) => {
  const errores: string[] = [];
  page.on('pageerror', (e) => errores.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errores.push(m.text()); });
  page.on('response', (r) => { if (r.status() >= 400) errores.push(`${r.status()} ${r.url()}`); });

  const res = await page.goto('/');
  expect(res?.status()).toBe(200);
  await expect(page.locator('h1')).toBeVisible();
  await recorrer(page);
  await page.waitForLoadState('networkidle');
  expect(errores).toEqual([]);
});

for (const ruta of PUBLICAS) {
  test(`todas las imágenes cargan: ${ruta}`, async ({ page }) => {
    await page.goto(ruta);
    await recorrer(page);
    const rotas = await page.evaluate(async () => {
      const imagenes = [...document.images].filter((i) => i.getAttribute('src'));
      // Las del carrusel fuera de vista son diferidas: se fuerzan para comprobarlas.
      await Promise.all(imagenes.map((i) => { i.loading = 'eager'; return i.decode().catch(() => {}); }));
      return imagenes.filter((i) => !i.naturalWidth).map((i) => i.currentSrc || i.src);
    });
    expect(rotas).toEqual([]);
  });

  for (const ancho of [320, 390]) {
    test(`celular de ${ancho}px sin scroll horizontal: ${ruta}`, async ({ browser, baseURL }) => {
      const context = await browser.newContext({ viewport: { width: ancho, height: 700 }, isMobile: true, hasTouch: true, baseURL });
      const page = await context.newPage();
      await page.route(/\/api\//, (r) => r.fulfill({ status: 204, body: '' }));
      await page.goto(ruta);
      await recorrer(page);
      const anchoReal = await page.evaluate(() => Math.max(window.innerWidth, document.documentElement.scrollWidth));
      expect(anchoReal).toBeLessThanOrEqual(ancho);
      await context.close();
    });
  }
}

for (const ruta of COMPARTIBLES) {
  test(`vista previa de WhatsApp: ${ruta}`, async ({ page, request }) => {
    await page.goto(ruta);
    const meta = (p: string) => page.locator(`meta[property="${p}"]`).getAttribute('content');
    expect(await meta('og:title')).toBeTruthy();
    expect(await meta('og:description')).toBeTruthy();

    // La etiqueta apunta a kadmiel.cl; el archivo se comprueba en la copia local.
    const imagen = new URL((await meta('og:image'))!);
    expect(imagen.origin).toBe('https://kadmiel.cl');
    const res = await request.get(imagen.pathname);
    expect(res.status()).toBe(200);
    expect(res.headers()['content-type']).toContain('image/jpeg');
    // WhatsApp suele omitir la vista previa si la imagen pesa demasiado.
    expect((await res.body()).length).toBeLessThan(300 * 1024);

    const medidas = await page.evaluate(async (src) => {
      const img = new Image();
      img.src = src;
      await img.decode();
      return [img.naturalWidth, img.naturalHeight];
    }, imagen.pathname);
    expect(medidas).toEqual([Number(await meta('og:image:width')), Number(await meta('og:image:height'))]);
  });
}

for (const ruta of ['/', '/software-libre', '/VistaViva', '/productos', '/AuroraLab', '/Cooperium', '/Puzzlaria']) {
  test(`el engranaje del pie lleva al panel: ${ruta}`, async ({ page }) => {
    await page.goto(ruta);
    const engranaje = page.locator('footer').getByRole('link', { name: 'Panel de administración' });
    await engranaje.scrollIntoViewIfNeeded();
    await engranaje.click();
    await expect(page).toHaveURL(/\/admin\/?$/);
  });
}

test('Ácida suena en la página de AuroraLab', async ({ page }) => {
  const errores: string[] = [];
  page.on('pageerror', (e) => errores.push(e.message));
  // Se escucha lo que el motor informa a la página: posición y nivel.
  await page.addInitScript(() => {
    const Original = AudioWorkletNode;
    (window as any).AudioWorkletNode = class extends Original {
      constructor(...a: ConstructorParameters<typeof AudioWorkletNode>) {
        super(...a);
        this.port.addEventListener('message', ({ data }) => { const w = window as any; w.pico = Math.max(w.pico ?? 0, data.nivel); w.pos = data.pos; });
      }
    };
  });
  await page.goto('/AuroraLab');
  await page.getByRole('button', { name: 'Escuchar', exact: true }).click();
  await expect.poll(() => page.evaluate(() => (window as any).pos ?? -1), { timeout: 10_000 }).toBeGreaterThan(4);
  expect(await page.evaluate(() => (window as any).pico)).toBeGreaterThan(0.02);
  await page.getByRole('button', { name: 'Filo' }).click();
  await expect(page.getByRole('slider', { name: 'Resonancia' })).toHaveAttribute('aria-valuenow', '88');
  await page.getByRole('button', { name: 'Detener' }).click();
  await expect.poll(() => page.evaluate(() => (window as any).pos)).toBe(-1);
  expect(errores).toEqual([]);
});

test('La banda de AuroraLab suena y cada instrumento se apaga solo', async ({ page }) => {
  await page.goto('/AuroraLab');
  const encendidos = () => page.locator('.bd-ins[aria-pressed="true"]').count();
  await page.locator('.bd-ins[data-id="piano"]').click();
  await expect(page.locator('.bd-ins.carga')).toHaveCount(0, { timeout: 15000 });
  expect(await encendidos()).toBe(1);
  // Suena de verdad: la tarjeta late con el nivel que mide el navegador.
  await expect.poll(() => page.locator('.bd-ins[data-id="piano"]').evaluate((b) => +(b as HTMLElement).style.getPropertyValue('--n')), { timeout: 15000 }).toBeGreaterThan(0.05);
  await page.locator('.bd-ins[data-id="piano"]').click();
  expect(await encendidos()).toBe(0);
  await page.locator('#bd-tocar').click();
  await expect(page.locator('.bd-ins.carga')).toHaveCount(0, { timeout: 15000 });
  expect(await encendidos()).toBe(8);
  await expect(page.locator('#bd-aviso')).toHaveText('Toca un instrumento para encenderlo o apagarlo.');
  // Ácida y la banda no se pisan.
  await page.locator('#ac-tocar').click();
  await expect(page.locator('#bd-tocar')).toHaveAttribute('aria-pressed', 'false');
});

test('Verbo canta lo que escribe quien visita', async ({ page }) => {
  const errores: string[] = [];
  page.on('pageerror', (e) => errores.push(e.message));
  await page.addInitScript(() => {
    const Original = AudioWorkletNode;
    (window as any).AudioWorkletNode = class extends Original {
      constructor(...a: ConstructorParameters<typeof AudioWorkletNode>) {
        super(...a);
        this.port.addEventListener('message', ({ data }) => { const w = window as any; if (data.silabas) w.sil = new TextDecoder().decode(data.silabas).split('\n'); else { w.pico = Math.max(w.pico ?? 0, data.nivel); w.pos = data.pos; } });
      }
    };
  });
  await page.goto('/AuroraLab');
  await page.locator('#vb-sola').click();
  await page.locator('#vb-letra').fill('El niño canta una canción');
  await page.locator('#vb-letra').press('Enter');
  await expect.poll(() => page.evaluate(() => (window as any).pos ?? -1), { timeout: 15_000 }).toBeGreaterThan(4);
  expect(await page.evaluate(() => (window as any).sil)).toEqual(['El', 'ni', 'ño', 'can', 'ta', 'u', 'na', 'can', 'ción']);
  expect(await page.evaluate(() => (window as any).pico)).toBeGreaterThan(0.02);
  await page.getByRole('button', { name: 'Robot' }).click();
  await expect(page.locator('#vb-tocar')).toHaveAttribute('aria-pressed', 'true');
  // Escuchar Ácida lo detiene, y sin letra no intenta cantar.
  await page.locator('#ac-tocar').click();
  await expect(page.locator('#vb-tocar')).toHaveAttribute('aria-pressed', 'false');
  await page.locator('#vb-letra').fill('  ');
  await page.locator('#vb-tocar').click();
  await expect(page.locator('#vb-aviso')).toHaveText('Escribe primero lo que quieres oír.');
  expect(errores).toEqual([]);
});

test('AuroraLab ofrece el sistema de quien visita y cada descarga existe', async ({ browser, baseURL }) => {
  const reglas = readFileSync('public/_redirects', 'utf8');
  for (const [ua, texto] of [['Mozilla/5.0 (Windows NT 10.0; Win64; x64)', 'Windows'], ['Mozilla/5.0 (X11; Linux x86_64)', 'Linux'], ['Mozilla/5.0 (Linux; Android 14)', 'Android']]) {
    const context = await browser.newContext({ userAgent: ua, baseURL });
    const page = await context.newPage();
    await page.goto('/AuroraLab');
    await expect(page.locator('#al-bajar')).toHaveText(`Descargar para ${texto}`);
    const enlaces = await page.locator('a[href^="/descargar/"]').evaluateAll((a) => a.map((x) => x.getAttribute('href')!));
    expect(enlaces.length).toBe(6);
    for (const e of enlaces) expect(reglas).toContain(`${e} https://`);
    await context.close();
  }
});

test('en el celular la comparativa muestra a Kadmiel sin deslizar hacia el costado', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto('/');
  const celdas = page.locator('#comparativa tbody td');
  await expect(celdas).toHaveCount(16);
  for (const celda of await celdas.all()) {
    const caja = (await celda.boundingBox())!;
    expect(caja.x).toBeGreaterThanOrEqual(0);
    expect(caja.x + caja.width).toBeLessThanOrEqual(320);
  }
});

test('el rompecabezas de Puzzlaria se arma y cobra vida', async ({ page }) => {
  const errores: string[] = [];
  page.on('pageerror', (e) => errores.push(e.message));
  await page.goto('/Puzzlaria');
  const sueltas = page.locator('.pieza:not(.puesta)');
  await expect(sueltas).toHaveCount(4);
  // Soltar lejos no la encaja; cerca de su lugar, sí.
  const arrastrar = async (dx: number, dy: number) => {
    const c = (await sueltas.first().boundingBox())!;
    await page.mouse.move(c.x + c.width / 2, c.y + c.height / 2);
    await page.mouse.down();
    await page.mouse.move(c.x + c.width / 2 + dx, c.y + c.height / 2 + dy, { steps: 6 });
    await page.mouse.up();
  };
  await arrastrar(0, 30);
  await expect(sueltas).toHaveCount(4);
  await page.getByRole('button', { name: 'Ármalo por mí' }).click();
  await expect(page.locator('#pz-aviso')).toContainText('Cobró vida');
  const cuadro = () => page.locator('.viva').evaluate((c) => (c as HTMLCanvasElement).toDataURL());
  const antes = await cuadro();
  await expect.poll(cuadro).not.toBe(antes);
  await page.getByRole('button', { name: 'Probar con otra' }).click();
  await expect(sueltas).toHaveCount(4);
  await page.locator('[data-escena="cosmos"]').click();
  await expect(page.locator('.despierta')).toHaveAttribute('data-escena', 'cosmos');
  expect(errores).toEqual([]);
});

test('la portada no publica testimonios de ejemplo', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#testimonios')).toHaveCount(SAMPLE_DATA ? 0 : 1);
  await expect(page.locator('body')).not.toContainText(/testimonios de ejemplo/i);
});
