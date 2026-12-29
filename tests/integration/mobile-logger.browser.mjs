// Run explicitly against a local production preview with the three TRACKER_* settings.
import assert from 'node:assert/strict';
import test from 'node:test';
import { pathToFileURL } from 'node:url';

const { TRACKER_PREVIEW_URL: url, TRACKER_BROWSER_DRIVER: driver, TRACKER_CHROMIUM: executablePath } = process.env;
assert.ok(url && driver && executablePath, 'Set TRACKER_PREVIEW_URL, TRACKER_BROWSER_DRIVER and TRACKER_CHROMIUM');

const { chromium, devices } = await import(pathToFileURL(driver).href);
const longNotes = 'Ajusta el asiento al 4, apoya ambos pies, baja los hombros y detén la extensión un segundo. Mantén la espalda contra el respaldo y vuelve despacio sin soltar la tensión.';

const inputWidths = (field) => field.evaluate((input) => {
  const style = getComputedStyle(input);
  const canvas = document.createElement('canvas').getContext('2d');
  canvas.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
  return {
    available: input.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight),
    required: canvas.measureText(input.value).width
  };
});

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
      const pageFits = () => page.evaluate(() => document.documentElement.scrollWidth === document.documentElement.clientWidth);
      assert.equal(await pageFits(), true);
      const compareSketch = width === 390 && scale === '100%';
      if (compareSketch) {
        const title = await page.getByRole('heading', { name: 'Rutina', exact: true }).boundingBox();
        const settings = await page.getByRole('link', { name: 'Ajustes', exact: true }).boundingBox();
        assert.ok(title.y < 40 && settings.y < title.y + title.height, 'Rutina and Ajustes share the top header');
      }
      await button('Registrar series de Polea alta').click();
      const weight = page.locator('#set-weight-0');
      await weight.waitFor();
      await page.evaluate(() => document.fonts.ready);
      assert.equal(await pageFits(), true);
      if (compareSketch) {
        await weight.fill('80');
        const reps = page.locator('#set-reps-0');
        const weightBox = await weight.boundingBox();
        const repsBox = await reps.boundingBox();
        assert.equal(weightBox.y, repsBox.y, 'short set values sit side by side at sketch width');
        assert.ok(repsBox.x > weightBox.x);
        await reps.fill('88');
        const { available, required } = await inputWidths(reps);
        assert.ok(available >= required + 2, `large repetitions need breathing room: ${required}px in ${available}px`);
        await reps.fill('10');
      }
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
      const { available, required } = await inputWidths(weight);
      const visible = opening.inputs.every(([top, bottom]) => top >= opening.top && bottom <= opening.bottom);
      assert.ok(visible && available >= required, `opening: ${JSON.stringify(opening)}; weight: ${required}px in ${available}px`);
      if (notes !== 'Asiento 4') {
        await page.getByText('Notas de la máquina', { exact: true }).click();
        assert.equal(await page.getByText(notes, { exact: true }).isVisible(), true);
      } else {
        assert.equal(await page.getByText(notes, { exact: true }).isVisible(), true);
      }
      if (compareSketch) {
        await page.getByText('Opciones de series', { exact: true }).click();
        await button('Aplicar a todas las series los valores de la serie 1').click();
        const last = page.getByRole('button', { name: /^Serie 3,/ });
        assert.match(await last.getAttribute('aria-label'), /125,125 kg × 10/);
        await button('Añadir serie').click();
        await page.locator('#set-weight-3').waitFor();
        await button('Quitar serie 4').click();
        assert.equal(await page.locator('#set-weight-3').count(), 0);
        await button('Guardar y completar').click();
        await button('Revisar sesión de Polea alta').waitFor();
        await page.getByText('Opciones de rutina', { exact: true }).click();
        await button('Editar Polea alta').click();
        await page.getByRole('heading', { name: 'Editar ejercicio' }).waitFor();
        await button('Cancelar').click();
        assert.equal(await button('Editar Polea alta').evaluate(item => item === document.activeElement), true);
      }
    } finally {
      await browser.close();
    }
  });
}
