// Run explicitly against a local production preview with the three TRACKER_* settings.
import assert from 'node:assert/strict';
import test from 'node:test';
import { pathToFileURL } from 'node:url';

const { TRACKER_PREVIEW_URL: url, TRACKER_BROWSER_DRIVER: driver, TRACKER_CHROMIUM: executablePath } = process.env;
assert.ok(url && driver && executablePath, 'Set TRACKER_PREVIEW_URL, TRACKER_BROWSER_DRIVER and TRACKER_CHROMIUM');

const { chromium, devices } = await import(pathToFileURL(driver).href);
const longNotes = 'Ajusta el asiento al 4, apoya ambos pies, baja los hombros y detén la extensión un segundo. Mantén la espalda contra el respaldo y vuelve despacio sin soltar la tensión.';

for (const [width, height, scale, notes] of [
  [390, 844, '100%', 'Asiento 4'],
  [320, 568, '100%', `${longNotes} ${longNotes}`],
  [320, 844, '200%', 'Asiento 4'],
  [320, 844, '200%', 'Asiento 4; pies apoyados y hombros bien bajos.']
]) {
  test(`first set is visible and readable at ${width}×${height}, ${scale} (${notes.length} note characters)`, async () => {
    const browser = await chromium.launch({ executablePath });
    try {
      const context = await browser.newContext({
        ...devices['Pixel 7'], viewport: { width, height }, reducedMotion: 'reduce'
      });
      const page = await context.newPage();
      page.setDefaultTimeout(7000);
      const button = (name) => page.getByRole('button', { name, exact: true });
      await page.goto(url);
      await button('Martes').click();
      await button('Añadir ejercicio').click();
      await page.locator('[name=nickname]').fill('Polea alta');
      await page.locator('[name=notes]').fill(notes);
      await button('Guardar').click();
      await page.evaluate((value) => { document.documentElement.style.fontSize = value; }, scale);
      await button('Registrar series de Polea alta').click();
      const weight = page.locator('#set-weight-0');
      await weight.waitFor();
      await page.evaluate(() => document.fonts.ready);
      const opening = await page.evaluate(() => {
        const rect = (selector) => document.querySelector(selector).getBoundingClientRect();
        const body = rect('.logger-body');
        const inputs = ['#set-weight-0', '#set-reps-0'].map((selector) => {
          const input = rect(selector);
          return [input.top, input.bottom];
        });
        return { top: Math.max(0, body.top), bottom: Math.min(innerHeight, body.bottom), inputs };
      });
      await weight.fill('125,125');
      const { available, required } = await weight.evaluate((input) => {
        const style = getComputedStyle(input);
        const canvas = document.createElement('canvas').getContext('2d');
        canvas.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
        return {
          available: input.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight),
          required: canvas.measureText(input.value).width
        };
      });
      const visible = opening.inputs.every(([top, bottom]) => top >= opening.top && bottom <= opening.bottom);
      assert.ok(visible && available >= required, `opening: ${JSON.stringify(opening)}; weight: ${required}px in ${available}px`);
      if (notes !== 'Asiento 4') {
        await page.getByText('Notas de la máquina', { exact: true }).click();
        assert.equal(await page.getByText(notes, { exact: true }).isVisible(), true);
      } else {
        assert.equal(await page.getByText(notes, { exact: true }).isVisible(), true);
      }
    } finally {
      await browser.close();
    }
  });
}
