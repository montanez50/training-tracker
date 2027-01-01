// Run explicitly against a local production preview with the three TRACKER_* settings.
import assert from 'node:assert/strict';
import test from 'node:test';
import { pathToFileURL } from 'node:url';

const { TRACKER_PREVIEW_URL: url, TRACKER_BROWSER_DRIVER: driver, TRACKER_CHROMIUM: executablePath } = process.env;
assert.ok(url && driver && executablePath, 'Set TRACKER_PREVIEW_URL, TRACKER_BROWSER_DRIVER and TRACKER_CHROMIUM');
const { chromium, devices } = await import(pathToFileURL(driver).href);

async function withPage(width, run) {
  const browser = await chromium.launch({ executablePath });
  try {
    const context = await browser.newContext({
      ...devices['Pixel 7'], viewport: { width, height: 844 }, reducedMotion: 'reduce'
    });
    const page = await context.newPage();
    page.setDefaultTimeout(7000);
    await run(page);
  } finally {
    await browser.close();
  }
}

test('the restore preview fits at 320 px and 200% text without changing restore behavior', () => withPage(320, async page => {
  await page.goto(new URL('/settings', url).href);
  await page.getByRole('button', { name: 'Restaurar JSON' }).waitFor();
  await page.evaluate(() => { document.documentElement.style.fontSize = '200%'; });
  const file = {
    format: 'training-tracker', version: 1, exportedAt: '2027-01-01T12:00:00.000Z', data: {
      routineEntries: [], exercises: [], photos: [], workouts: [], exerciseLogs: [], drafts: [], keepAwake: false
    }
  };
  await page.locator('input[type=file]').setInputFiles({
    name: `${'entrenamiento'.repeat(8)}.json`, mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(file))
  });
  const heading = page.getByRole('heading', { name: 'Vista previa de la copia' });
  await heading.waitFor();
  assert.equal(await heading.evaluate(el => el === document.activeElement), true);
  const [clientWidth, scrollWidth] = await page.evaluate(() => [
    document.documentElement.clientWidth, document.documentElement.scrollWidth
  ]);
  assert.equal(scrollWidth, clientWidth);
  for (const control of [
    page.getByRole('table', { name: 'Comparación de datos actuales y de la copia' }),
    page.getByRole('button', { name: 'Reemplazar datos locales' })
  ]) {
    const rect = await control.boundingBox();
    assert.ok(rect.x >= 0 && rect.x + rect.width <= clientWidth, JSON.stringify(rect));
  }
  await page.getByRole('button', { name: 'Cancelar' }).click();
  await page.getByText('Restauración cancelada. No se modificaron tus datos.', { exact: true }).waitFor();
  assert.equal(await page.getByRole('button', { name: 'Restaurar JSON' }).evaluate(el => el === document.activeElement), true);
}));

test('rest controls move keyboard focus to Stop and back to the chosen preset', () => withPage(390, async page => {
  await page.goto(url);
  const rest = page.getByRole('complementary', { name: 'Temporizador de descanso' });
  const preset = rest.getByRole('button', { name: 'Iniciar descanso de 90 segundos' });
  await page.waitForFunction(() => {
    const button = document.querySelector('button[aria-label="Iniciar descanso de 90 segundos"]');
    return button && !button.disabled;
  });
  await preset.focus();
  await page.keyboard.press('Enter');
  await rest.getByRole('timer').waitFor();
  const stop = rest.getByRole('button', { name: 'Detener' });
  await page.waitForFunction(() => document.activeElement?.textContent.trim() === 'Detener');
  assert.equal(await stop.evaluate(el => el === document.activeElement), true);
  await page.keyboard.press('Enter');
  await preset.waitFor();
  await page.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === 'Iniciar descanso de 90 segundos');
  assert.equal(await preset.evaluate(el => el === document.activeElement), true);
  assert.equal(await rest.getByRole('timer').count(), 0);
}));

test('the browser theme color matches the app canvas', () => withPage(390, async page => {
  await page.goto(url);
  const { theme, canvas } = await page.evaluate(() => {
    const color = document.createElement('canvas').getContext('2d');
    color.fillStyle = getComputedStyle(document.documentElement).backgroundColor;
    return { theme: document.querySelector('meta[name="theme-color"]').content.toLowerCase(), canvas: color.fillStyle };
  });
  assert.equal(theme, canvas);
}));
