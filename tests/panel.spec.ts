import { test, expect } from '@playwright/test';

for (const [ruta, seccion] of [['/admin', 'Clientes'], ['/admin/desarrollo', 'Desarrollo'], ['/admin/accesos', 'Accesos']]) {
  test(`el panel tiene menú, cierre de sesión y pie: ${ruta}`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 740 });
    await page.goto(ruta);
    const menu = page.getByRole('navigation', { name: 'Secciones del panel' });
    await expect(menu.getByRole('link')).toHaveCount(3);
    await expect(menu.locator('[aria-current=page]')).toHaveText(seccion);
    await expect(page.locator('header').getByRole('link', { name: 'Cerrar sesión' })).toHaveAttribute('href', '/cdn-cgi/access/logout');
    await expect(page.locator('footer')).toContainText('Panel privado');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
    // Marca y cierre de sesión en la primera fila; el menú, debajo.
    expect((await page.locator('header').boundingBox())!.height).toBeLessThan(125);
  });
}
