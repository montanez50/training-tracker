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
        await page.getByLabel('Más opciones de series', { exact: true }).click();
        await button('Descartar borrador').click();
        await button('Conservar borrador').click();
        await button('Aplicar a todas las series los valores de la serie 1').click();
        const last = page.getByRole('button', { name: /^Serie 3,/ });
        assert.match(await last.getAttribute('aria-label'), /125,125 kg × 10/);
        await button('Añadir serie').click();
        await page.locator('#set-weight-3').waitFor();
        await button('Quitar serie 4').click();
        assert.equal(await page.locator('#set-weight-3').count(), 0);
        await button('Guardar y completar').click();
        await button('Revisar sesión de Polea alta').waitFor();
        await page.getByText('Editar rutina', { exact: true }).click();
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

for (const [name, verify, wakeSupported] of [
  ['routine edit options remain a compact disclosure', async (page, button) => {
    await button('Añadir ejercicio').click();
    await page.locator('[name=nickname]').fill('Polea alta');
    await button('Guardar').click();
    const routine = page.getByText('Editar rutina', { exact: true });
    assert.match((await routine.innerText()).trim(), /^Editar rutina$/);
    await routine.click();
    await button('Editar Polea alta').waitFor();
  }],
  ...[true, false].map(supported => [
    `screen badge toggles directly when the browser ${supported ? 'holds' : 'cannot hold'} the lock`,
    async (page) => {
      const screen = page.getByRole('switch', { name: 'Pantalla: mantener pantalla encendida' });
      assert.equal(await screen.isVisible(), true);
      assert.equal(await screen.getAttribute('aria-checked'), 'false');
      const color = () => screen.locator('span').evaluate(el => getComputedStyle(el).backgroundColor);
      const idle = await color();
      const status = (label) => page.waitForFunction(value =>
        document.getElementById('wake-lock-state')?.textContent === value, label);
      await screen.click();
      await status(supported ? 'Activo' : 'No disponible en este navegador');
      assert.equal(await screen.getAttribute('aria-checked'), 'true');
      assert.equal(await color(), supported ? 'rgb(189, 235, 255)' : idle);
      if (!supported) assert.equal(await page.getByText('No disponible en este navegador', { exact: true }).isVisible(), true);
      await screen.click();
      await status('Desactivado');
      assert.equal(await screen.getAttribute('aria-checked'), 'false');
      assert.equal(await color(), idle);
    },
    supported
  ]),
  ['adding an exercise opens a focused sheet with Save anchored', async (page, button) => {
    const heading = page.getByRole('heading', { name: 'Añadir ejercicio', exact: true });
    const open = button('Añadir ejercicio');
    await open.click();
    const sheet = page.getByRole('dialog', { name: 'Añadir ejercicio' });
    assert.equal(await sheet.isVisible(), true);
    assert.equal(await heading.evaluate(el => el === document.activeElement), true);
    const save = await sheet.getByRole('button', { name: 'Guardar', exact: true }).boundingBox();
    assert.ok(save.height >= 56 && save.y + save.height <= 844);
    await page.keyboard.press('Escape');
    await sheet.waitFor({ state: 'hidden' });
    assert.equal(await open.evaluate(el => el === document.activeElement), true);
  }],
  ['adding a set is direct and opens its controls', async (page, button) => {
    await button('Añadir ejercicio').click();
    await page.locator('[name=nickname]').fill('Polea alta');
    await button('Guardar').click();
    await button('Registrar series de Polea alta').click();
    const add = button('Añadir serie');
    await add.waitFor();
    await add.click();
    const fourth = page.locator('#set-weight-3');
    await fourth.waitFor();
    assert.equal(await fourth.evaluate(el => el === document.activeElement), true);
  }],
  ['the rest timer only offers Stop while running', async (page, button) => {
    const rest = page.getByRole('complementary', { name: 'Temporizador de descanso' });
    await button('Iniciar descanso de 60 segundos').click();
    await rest.getByRole('timer').waitFor();
    assert.equal(await rest.getByText('Cambiar duración').count(), 0);
    assert.deepEqual(await rest.getByRole('button').allTextContents(), ['Detener']);
    await button('Detener').click();
    assert.equal(await rest.getByText('Sin temporizador').count(), 0);
    for (const seconds of [60, 90, 120]) {
      await button(`Iniciar descanso de ${seconds} segundos`).waitFor();
    }
  }]
]) {
  test(name, async () => {
    const browser = await chromium.launch({ executablePath });
    try {
      const context = await browser.newContext({
        ...devices['Pixel 7'], viewport: { width: 390, height: 844 }, reducedMotion: 'reduce'
      });
      const page = await context.newPage();
      page.setDefaultTimeout(7000);
      if (wakeSupported !== undefined) {
        await page.addInitScript(supported => {
          Object.defineProperty(navigator, 'wakeLock', {
            value: supported ? { async request() {
              const lock = new EventTarget();
              lock.released = false;
              lock.release = async () => {
                lock.released = true;
                lock.dispatchEvent(new Event('release'));
              };
              return lock;
            } } : undefined
          });
        }, wakeSupported);
      }
      await page.goto(url);
      await verify(page, (label) => page.getByRole('button', { name: label, exact: true }));
    } finally {
      await browser.close();
    }
  });
}
