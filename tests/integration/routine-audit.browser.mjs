// Run explicitly against a local production preview with the three TRACKER_* settings.
import assert from 'node:assert/strict';
import test from 'node:test';
import { pathToFileURL } from 'node:url';

const { TRACKER_PREVIEW_URL: url, TRACKER_BROWSER_DRIVER: driver, TRACKER_CHROMIUM: executablePath } = process.env;
assert.ok(url && driver && executablePath, 'Set TRACKER_PREVIEW_URL, TRACKER_BROWSER_DRIVER and TRACKER_CHROMIUM');
const { chromium, devices } = await import(pathToFileURL(driver).href);
const empty = 'No hay ejercicios en esta rutina';
const nameError = 'Introduce un nombre si el ejercicio no tiene foto.';

function scenario(title, verify, width = 390, scale = '100%') {
  test(title, async () => {
    const browser = await chromium.launch({ executablePath });
    try {
      const context = await browser.newContext({
        ...devices['Pixel 7'], viewport: { width, height: 844 }, reducedMotion: 'reduce'
      });
      const page = await context.newPage();
      page.setDefaultTimeout(4000);
      await page.clock.setFixedTime(new Date('2027-01-04T12:00:00'));
      await page.goto(url);
      await page.evaluate((scale) => { document.documentElement.style.fontSize = scale; }, scale);
      await verify(page, (name) => page.getByRole('button', { name, exact: true }));
    } finally {
      await browser.close();
    }
  });
}

const focused = (locator) => locator.evaluate((el) => document.activeElement === el);
const fits = (locator) => locator.evaluate((el) => el.scrollWidth <= el.clientWidth);
const nickname = (page) => page.locator('[name=nickname]');

async function addPhoto(page) {
  const png = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 120;
    canvas.height = 100;
    canvas.getContext('2d').fillRect(0, 0, 120, 100);
    return canvas.toDataURL('image/png').split(',')[1];
  });
  await page.locator('input[type=file]:not([capture])').setInputFiles({
    name: 'machine.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64')
  });
  await page.getByText('Recorte para la rutina', { exact: true }).waitFor();
}

scenario('empty routine only mentions the existing reuse action when there is a choice', async (page, button) => {
  const panel = page.getByText(empty, { exact: true }).locator('..');
  await panel.waitFor();
  assert.equal(await button('Elegir existente').count(), 0);
  assert.deepEqual(await panel.locator('p').allTextContents().then((lines) => lines.map((line) => line.trim())),
    [empty, 'Añade un ejercicio.']);
  await button('Añadir ejercicio').click();
  await nickname(page).fill('Remo');
  await button('Guardar').click();
  await button('Registrar series de Remo').waitFor();
  await button('Martes').click();
  await panel.getByText('Añade un ejercicio o usa Elegir existente.', { exact: true }).waitFor();
  assert.equal(await button('Elegir existente').count(), 1);
  assert.equal(await button('Añadir ejercicio').count(), 1);
  await button('Elegir existente').click();
  await page.keyboard.press('ArrowDown');
  await page.locator('[name=reps]').fill('8');
  await button('Guardar').click();
  await button('Registrar series de Remo').getByText('3 series · 8 rep.', { exact: true }).waitFor();
  await button('Lunes').click();
  await button('Registrar series de Remo').getByText('3 series · 10 rep.', { exact: true }).waitFor();
});

scenario('persisted draft resumes on its own card, not another routine or training date', async (page, button) => {
  const card = button('Registrar series de Polea');
  const marker = card.getByText('Continuar registro', { exact: true });
  await button('Añadir ejercicio').click();
  await nickname(page).fill('Polea');
  await button('Guardar').click();
  await card.click();
  await button('Cerrar').click();
  await card.waitFor();
  assert.equal(await marker.count(), 0);
  await page.keyboard.press('Enter');
  await page.locator('#set-weight-0').fill('40');
  await page.locator('#set-reps-0').fill('8');
  await button('Cerrar').click();
  await marker.waitFor();
  assert.equal(await focused(card), true);
  await page.reload();
  await marker.waitFor();
  await button('Martes').click();
  await button('Elegir existente').click();
  await page.keyboard.press('ArrowDown');
  await button('Guardar').click();
  await card.waitFor();
  assert.equal(await marker.count(), 0);
  await button('Lunes').click();
  await marker.waitFor();
  await card.click();
  assert.equal(await page.locator('#set-weight-0').inputValue(), '40');
  assert.equal(await page.locator('#set-reps-0').inputValue(), '8');
  await button('Cerrar').click();
  await page.clock.setFixedTime(new Date('2027-01-05T12:00:00'));
  await page.evaluate(() => window.dispatchEvent(new Event('pageshow')));
  await page.locator('.routine-header time[datetime="2027-01-05"]').waitFor();
  await button('Lunes').click();
  await card.waitFor();
  assert.equal(await marker.count(), 0);
  await page.getByText('Borradores de otras fechas (1)', { exact: true }).waitFor();
});

scenario('exercise editor guards changed cancel and Escape, retaining values and restoring keyboard focus', async (page, button) => {
  const open = button('Añadir ejercicio');
  const cancel = button('Cancelar');
  const warning = page.getByRole('alertdialog', { name: '¿Descartar los cambios?' });
  const keep = button('Conservar cambios');
  await open.click();
  await cancel.press('Enter');
  await cancel.waitFor({ state: 'hidden' });
  assert.equal(await focused(open), true);
  await open.press('Enter');
  await nickname(page).fill('Remo');
  await page.keyboard.press('Escape');
  await warning.waitFor();
  assert.equal(await focused(keep), true);
  assert.equal(await fits(warning), true);
  await page.keyboard.press('Tab');
  assert.equal(await focused(button('Descartar cambios')), true);
  await page.keyboard.press('Shift+Tab');
  await keep.press('Enter');
  assert.equal(await focused(nickname(page)), true);
  assert.equal(await nickname(page).inputValue(), 'Remo');
  await button('Guardar').click();
  await button('Registrar series de Remo').waitFor();
  await button('Editar rutina').click();
  const edit = button('Editar Remo');
  await edit.press('Enter');
  await page.locator('[name=reps]').fill('8');
  await cancel.press('Enter');
  await warning.waitFor();
  await page.keyboard.press('Escape');
  assert.equal(await focused(cancel), true);
  assert.equal(await page.locator('[name=reps]').inputValue(), '8');
  await cancel.press('Enter');
  await button('Descartar cambios').press('Enter');
  await edit.waitFor();
  assert.equal(await focused(edit), true);
  await edit.press('Enter');
  assert.equal(await page.locator('[name=reps]').inputValue(), '10');
  await page.locator('[name=reps]').fill('8');
  await page.locator('[name=reps]').fill('10');
  await page.keyboard.press('Escape');
  await cancel.waitFor({ state: 'hidden' });
}, 320, '200%');

scenario('name is required only without a photo; a staged photo is preserved or discarded with the form', async (page, button) => {
  const save = button('Guardar');
  const editor = page.getByRole('dialog', { name: 'Añadir ejercicio', exact: true });
  await button('Añadir ejercicio').click();
  await nickname(page).fill('  ');
  await save.click();
  await editor.getByRole('alert').getByText(nameError, { exact: true }).waitFor();
  assert.equal(await focused(nickname(page)), true);
  await nickname(page).fill('');
  await addPhoto(page);
  await button('Cancelar').click();
  await button('Conservar cambios').click();
  await page.getByText('Recorte para la rutina', { exact: true }).waitFor();
  await button('Cancelar').click();
  await button('Descartar cambios').click();
  await page.getByText(empty, { exact: true }).waitFor();
  assert.equal(await page.getByRole('list', { name: 'Ejercicios del lunes' }).count(), 0);
  await button('Añadir ejercicio').click();
  await addPhoto(page);
  await save.click();
  const thumbnail = page.getByRole('img', { name: 'Foto de la máquina' });
  await thumbnail.waitFor();
  await button('Editar rutina').click();
  const row = page.getByRole('list', { name: 'Ejercicios del lunes' }).getByRole('button');
  await row.click();
  assert.equal(await nickname(page).inputValue(), '');
  await button('Ajustar recorte').click();
  await page.keyboard.press('Escape');
  await row.waitFor();
  await row.click();
  await button('Ajustar recorte').click();
  await page.getByRole('slider', { name: 'Acercamiento' }).press('ArrowRight');
  await page.keyboard.press('Escape');
  await button('Conservar cambios').waitFor();
  await button('Conservar cambios').click();
  assert.notEqual(await page.getByRole('slider', { name: 'Acercamiento' }).inputValue(), '1');
  await button('Conservar foto actual').click();
  await page.locator('[name=notes]').fill('Asiento 4');
  await save.click();
  await page.getByRole('dialog', { name: 'Editar ejercicio', exact: true }).waitFor({ state: 'hidden' });
  assert.equal(await row.getByRole('img').count(), 1);
});

scenario('leading rows load eagerly without promoting a distant thumbnail past photo-less rows', async (page, button) => {
  for (let index = 0; index < 26; index++) {
    await button('Añadir ejercicio').click();
    await nickname(page).fill(`Máquina ${index}`);
    if ([0, 2, 14, 25].includes(index)) await addPhoto(page);
    await button('Guardar').click();
    await button(`Registrar series de Máquina ${index}`).waitFor();
  }
  const revisit = await page.context().newPage();
  revisit.setDefaultTimeout(4000);
  await revisit.goto(url);
  await revisit.getByRole('button', { name: 'Lunes', exact: true }).click();
  const photos = revisit.getByRole('img', { name: 'Foto de la máquina' });
  const mixed = revisit.getByRole('button', { name: 'Registrar series de Máquina 14', exact: true }).getByRole('img');
  const distant = revisit.getByRole('button', { name: 'Registrar series de Máquina 25', exact: true }).getByRole('img');
  await distant.waitFor();
  assert.deepEqual(await photos.evaluateAll((images) => images.map((img) => [img.loading, img.width, img.height])),
    [['eager', 96, 80], ['eager', 96, 80], ['lazy', 96, 80], ['lazy', 96, 80]]);
  assert.deepEqual(await mixed.evaluate((img) => [img.hasAttribute('src'), img.naturalWidth]), [false, 0]);
  const before = await distant.evaluate((img) => ({
    distance: img.getBoundingClientRect().top - innerHeight, naturalWidth: img.naturalWidth
  }));
  assert.ok(before.distance > 0, JSON.stringify(before));
  assert.equal(before.naturalWidth, 0, JSON.stringify(before));
  await distant.scrollIntoViewIfNeeded();
  await revisit.waitForFunction(() => {
    const row = document.querySelector('button[aria-label="Registrar series de Máquina 25"]');
    return row?.querySelector('img')?.naturalWidth > 0;
  });
});
