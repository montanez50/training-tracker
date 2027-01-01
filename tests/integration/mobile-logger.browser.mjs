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

const focused = (locator) => locator.evaluate((item) => item === document.activeElement);
const series = (page, number) => page.getByRole('button', { name: new RegExp(`^Serie ${number},`) });
const field = (page, name, number) => page.locator(`#set-${name}-${number - 1}`);

async function openExample(page, button) {
  await button('Martes').click();
  await button('Añadir ejercicio').click();
  await page.locator('[name=nickname]').fill('Remo T');
  await button('Guardar').click();
  await button('Registrar series de Remo T').click();
}

for (const [width, height, scale, notes] of [
  [390, 844, '100%', 'Asiento 4'],
  [390, 844, '200%', `${longNotes} ${longNotes}`],
  [320, 568, '100%', `${longNotes} ${longNotes}`],
  [320, 568, '200%', `${longNotes} ${longNotes}`],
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
      const machine = height === 568 && scale === '200%' ? 'Polea independiente' : 'Polea alta';
      await page.locator('[name=nickname]').fill(machine);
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
      await button(`Registrar series de ${machine}`).click();
      const weight = page.locator('#set-weight-0');
      await weight.waitFor();
      await page.evaluate(() => document.fonts.ready);
      assert.equal(await pageFits(), true);
      assert.equal(await page.getByRole('dialog').getByRole('timer').count(), 0);
      for (const control of [button('Sin peso'), button('Usar 10 reps'), button('Aumentar peso de la serie 1')]) {
        assert.ok((await control.boundingBox()).height >= 48);
      }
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
        const heights = Object.fromEntries(['.machine', '.series-legend', '.series-heading', '.sheet-header', '.sheet-footer']
          .map((selector) => [selector, rect(selector).height]));
        return {
          top: Math.max(0, body.top), bottom: Math.min(innerHeight, body.bottom),
          inputs, heights, firstHeading: rect('.series-heading').bottom
        };
      });
      await weight.fill('125,125');
      const { available, required } = await inputWidths(weight);
      const visible = height === 568 && scale === '200%'
        ? opening.firstHeading <= opening.bottom && opening.inputs[0][1] <= opening.bottom
        : opening.inputs.every(([top, bottom]) => top >= opening.top && bottom <= opening.bottom);
      assert.ok(visible && available >= required, `opening: ${JSON.stringify(opening)}; weight: ${required}px in ${available}px`);
      if (notes !== 'Asiento 4') {
        const notesControl = page.locator('summary[aria-label="Notas de la máquina"]');
        assert.equal(await page.getByText(notes, { exact: true }).isVisible(), false);
        assert.equal(await notesControl.locator('xpath=ancestor::section[contains(@class, "machine")]').count(), 1);
        await notesControl.focus();
        await page.keyboard.press('Enter');
        assert.equal(await page.getByText(notes, { exact: true }).isVisible(), true);
      } else {
        assert.equal(await page.getByText(notes, { exact: true }).isVisible(), true);
      }
      if (compareSketch) {
        await button('Descartar borrador').click();
        await button('Conservar borrador').click();
        const copy = button('Copiar a todas las series los valores de la serie 1');
        assert.ok((await copy.boundingBox()).y < (await weight.boundingBox()).y);
        await copy.click();
        const last = page.getByRole('button', { name: /^Serie 3,/ });
        assert.match(await last.getAttribute('aria-label'), /125,125 kg × 10/);
        await button('Añadir serie').click();
        await page.locator('#set-weight-3').waitFor();
        const remove = button('Quitar la serie 4');
        assert.equal(await remove.isVisible(), false);
        await page.getByLabel('Opciones de la serie 4', { exact: true }).click();
        await remove.click();
        assert.equal(await page.locator('#set-weight-3').count(), 0);
        await button('Guardar y completar').click();
        await button('Revisar sesión de Polea alta').waitFor();
        await button('Editar rutina').click();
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
  ['weight never supplies reps, and save explains and focuses only the invalid field', async (page, button) => {
    await openExample(page, button);
    const copy = button('Copiar a todas las series los valores de la serie 1');
    const weight = field(page, 'weight', 1);
    const reps = page.getByRole('textbox', { name: 'Reps de la serie 1', exact: true });
    const save = button('Guardar y completar');
    assert.equal(await copy.isDisabled(), true);
    await weight.fill('40');
    assert.equal(await field(page, 'reps', 1).inputValue(), '');
    assert.equal(await copy.isDisabled(), true);
    await save.focus();
    await page.keyboard.press('Enter');
    assert.equal(await focused(reps), true);
    assert.notEqual(await weight.getAttribute('aria-invalid'), 'true');
    assert.equal(await reps.getAttribute('aria-invalid'), 'true');
    assert.equal(await page.locator(`#${await reps.getAttribute('aria-describedby')}`).textContent(), 'Introduce un número entero de reps mayor que 0.');
    await button('Usar 10 reps').click();
    assert.equal(await reps.inputValue(), '10');
    assert.equal(await copy.isEnabled(), true);
    await weight.fill('0,0001');
    await save.click();
    assert.equal(await focused(weight), true);
    assert.equal(await weight.getAttribute('aria-invalid'), 'true');
    assert.notEqual(await reps.getAttribute('aria-invalid'), 'true');
    assert.equal(await page.locator(`#${await weight.getAttribute('aria-describedby')}`).textContent(), 'Introduce un peso de 0 o más, con hasta 3 decimales.');
    await button('Sin peso').click();
    assert.deepEqual([await weight.inputValue(), await reps.inputValue()], ['0', '10']);
    await series(page, 2).click();
    await button('Sin peso').click();
    assert.deepEqual([await field(page, 'weight', 2).inputValue(), await field(page, 'reps', 2).inputValue()], ['0', '']);
    await button('Aumentar peso de la serie 2').click();
    assert.equal(await field(page, 'reps', 2).inputValue(), '');
    assert.equal(await button('Revisar sesión de Remo T').count(), 0);
  }],
  ['partial and discard confirmations focus their warnings and return to the opener', async (page, button) => {
    await openExample(page, button);
    const save = button('Guardar y completar');
    await field(page, 'weight', 1).fill('40');
    await field(page, 'reps', 1).fill('8');
    await save.focus();
    await page.keyboard.press('Enter');
    assert.equal(await focused(page.getByText('Se guardarán solo las series completas.')), true);
    await page.keyboard.press('Escape');
    assert.equal(await focused(save), true);
    assert.equal(await button('Revisar sesión de Remo T').count(), 0);

    const discard = button('Descartar borrador');
    await series(page, 1).click();
    assert.equal(await discard.count(), 1);
    assert.equal(await discard.locator('xpath=ancestor::footer').count(), 1);
    await discard.focus();
    await page.keyboard.press('Enter');
    assert.equal(await focused(page.getByText('Se perderán los cambios del borrador, no las series ya guardadas.')), true);
    await button('Conservar borrador').click();
    assert.equal(await focused(discard), true);
    await series(page, 1).click();
    assert.deepEqual([await field(page, 'weight', 1).inputValue(), await field(page, 'reps', 1).inputValue()], ['40', '8']);
    await discard.click();
    await button('Confirmar descarte').click();
    await button('Registrar series de Remo T').click();
    assert.deepEqual([await field(page, 'weight', 1).inputValue(), await field(page, 'reps', 1).inputValue()], ['', '']);
    await field(page, 'weight', 1).fill('40');
    await field(page, 'reps', 1).fill('8');
    await save.click();
    await button('Completar con 1 de 3 series').click();
    await button('Revisar sesión de Remo T').getByText('Registrado: 40 kg × 8', { exact: true }).waitFor();
  }],
  ['copy protects 40 × 8 and partial drafts; replace and remove undo persist without reverting later edits', async (page, button) => {
    await openExample(page, button);
    const saved = page.getByText('Borrador guardado', { exact: true });
    const undo = button('Deshacer');
    const options = (number) => page.getByLabel(`Opciones de la serie ${number}`, { exact: true });
    const copy = button('Copiar a todas las series los valores de la serie 1');
    const replace = button('Reemplazar 2 series');
    const summary = (number) => series(page, number).getAttribute('aria-label');
    async function observePersisted(verify) {
      const observer = await page.context().newPage();
      try {
        const action = (name) => observer.getByRole('button', { name, exact: true });
        await observer.goto(url);
        await action('Martes').click();
        await action('Registrar series de Remo T').click();
        await verify(observer);
      } finally {
        await observer.close();
      }
    }
    assert.equal(await saved.count(), 0);
    await field(page, 'weight', 1).fill('25');
    await field(page, 'reps', 1).fill('10');
    await series(page, 2).click();
    await field(page, 'weight', 2).fill('40');
    await field(page, 'reps', 2).fill('8');
    await button('Añadir serie').click();
    await field(page, 'weight', 4).fill('35');
    await field(page, 'reps', 4).fill('');
    await series(page, 1).click();
    await copy.click();
    assert.match(await summary(2), /40 kg × 8/);
    assert.match(await summary(3), /25 kg × 10/);
    assert.match(await summary(4), /Incompleta/);
    assert.equal(await copy.isDisabled(), true);
    await saved.waitFor();
    await button('Cerrar').click();
    await button('Registrar series de Remo T').click();
    assert.match(await summary(2), /40 kg × 8/);
    assert.match(await summary(3), /25 kg × 10/);
    assert.match(await summary(4), /Incompleta/);
    assert.equal(await saved.count(), 0);

    await options(1).click();
    await replace.click();
    assert.equal(await focused(page.getByText('Se reemplazarán los valores de 2 series.')), true);
    await button('Seguir editando').click();
    assert.equal(await focused(replace), true);
    assert.match(await summary(2), /40 kg × 8/);
    assert.match(await summary(4), /Incompleta/);
    await page.clock.install();
    await page.clock.fastForward(500);
    assert.equal(await saved.count(), 0, 'cancel and no-op copy never autosave');
    assert.equal(await undo.count(), 0);
    await replace.click();
    await button('Confirmar reemplazo').click();
    assert.match(await summary(2), /25 kg × 10/);
    assert.match(await summary(4), /25 kg × 10/);
    await saved.waitFor();
    await observePersisted(async (observer) => {
      for (const number of [1, 2, 3, 4]) assert.match(await series(observer, number).getAttribute('aria-label'), /25 kg × 10/);
    });
    await undo.click();
    await saved.waitFor();
    assert.match(await summary(2), /40 kg × 8/);
    assert.match(await summary(4), /Incompleta/);
    await button('Cerrar').click();
    await button('Registrar series de Remo T').click();
    assert.match(await summary(2), /40 kg × 8/);
    await series(page, 4).click();
    assert.deepEqual([await field(page, 'weight', 4).inputValue(), await field(page, 'reps', 4).inputValue()], ['35', '']);

    await options(4).click();
    await button('Quitar la serie 4').click();
    assert.equal(await series(page, 4).count(), 0);
    await saved.waitFor();
    await observePersisted(async (observer) => {
      assert.equal(await series(observer, 4).count(), 0);
      assert.match(await series(observer, 2).getAttribute('aria-label'), /40 kg × 8/);
    });
    await undo.click();
    await saved.waitFor();
    await button('Cerrar').click();
    await button('Registrar series de Remo T').click();
    assert.match(await summary(4), /Incompleta/);
    assert.match(await summary(2), /40 kg × 8/);
    await series(page, 2).click();
    await options(2).click();
    await button('Quitar la serie 2').click();
    await undo.waitFor();
    await field(page, 'reps', 2).fill('12');
    assert.equal(await undo.count(), 0);
    await button('Cerrar').click();
    await button('Registrar series de Remo T').click();
    assert.match(await summary(2), /25 kg × 12/);
    assert.match(await summary(3), /Incompleta/);

    await options(1).click();
    await replace.click();
    await button('Confirmar reemplazo').click();
    await saved.waitFor();
    await observePersisted(async (observer) => {
      await series(observer, 2).click();
      await field(observer, 'reps', 2).fill('14');
      await observer.getByText('Borrador guardado', { exact: true }).waitFor();
    });
    await undo.click();
    await page.getByRole('alert').getByText(/^Esta sesión cambió en otra pestaña/).waitFor();
    assert.equal(await saved.count(), 0);
    await observePersisted(async (observer) => {
      assert.match(await series(observer, 2).getAttribute('aria-label'), /25 kg × 14/);
      assert.match(await series(observer, 3).getAttribute('aria-label'), /25 kg × 10/);
    });
  }],
  ['draft autosave is announced after success, never after an offline write failure', async (page, button) => {
    await openExample(page, button);
    const saved = page.getByText('Borrador guardado', { exact: true });
    await page.clock.install();
    await page.evaluate(() => {
      const put = IDBObjectStore.prototype.put;
      IDBObjectStore.prototype.put = function (...args) {
        IDBObjectStore.prototype.put = put;
        throw new Error('Test write failure');
      };
    });
    await page.context().setOffline(true);
    await field(page, 'weight', 1).fill('40');
    assert.equal(await saved.count(), 0);
    await page.getByRole('alert').getByText('No se pudo guardar el borrador en el dispositivo. Tus cambios siguen en pantalla.').waitFor();
    assert.equal(await saved.count(), 0);
    await field(page, 'reps', 1).fill('8');
    await saved.waitFor();
    await page.context().setOffline(false);
    await button('Cerrar').click();
    await button('Registrar series de Remo T').click();
    assert.deepEqual([await field(page, 'weight', 1).inputValue(), await field(page, 'reps', 1).inputValue()], ['40', '8']);
  }],
  ['the exercise editor offers photo removal only after selection and confirms saving briefly', async (page, button) => {
    await button('Añadir ejercicio').click();
    const remove = button('Quitar foto');
    assert.equal(await button('Omitir por ahora').count(), 0);
    assert.equal(await remove.count(), 0);
    const png = await page.evaluate(() => {
      const canvas = document.createElement('canvas');
      canvas.width = 120;
      canvas.height = 100;
      const drawing = canvas.getContext('2d');
      drawing.fillRect(0, 0, 120, 100);
      return canvas.toDataURL('image/png').split(',')[1];
    });
    await page.locator('input[type=file]:not([capture])').setInputFiles({
      name: 'demo.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64')
    });
    await remove.click();
    assert.equal(await remove.count(), 0);
    await page.locator('[name=nickname]').fill('Remo T');
    await button('Guardar').click();
    const saved = page.getByText('Ejercicio añadido', { exact: true });
    await saved.waitFor();
    assert.equal(await page.getByText('Rutina guardada.', { exact: true }).count(), 0);
    await button('Registrar series de Remo T').getByText('Sin foto', { exact: true }).waitFor();
    await saved.waitFor({ state: 'hidden' });
  }],
  ['weekend catch-up uses a weekday routine without changing the workout date', async (page, button) => {
    const days = page.getByRole('group', { name: 'Día de la rutina' });
    const visibleDays = async () => {
      await days.getByRole('button', { name: 'Lunes', exact: true }).waitFor();
      return (await days.getByRole('button').allTextContents()).map(text => text.trim());
    };
    const date = page.locator('.routine-header time');
    await page.clock.setFixedTime(new Date('2027-01-01T12:00:00'));
    await page.goto(url);
    assert.deepEqual(await visibleDays(), ['Lun', 'Mar', 'Mié', 'Jue', 'Vie']);
    assert.equal(await button('Viernes').getAttribute('aria-pressed'), 'true');

    await page.clock.setFixedTime(new Date('2027-01-02T12:00:00'));
    await page.evaluate(() => window.dispatchEvent(new Event('pageshow')));
    await page.locator('.routine-header time[datetime="2027-01-02"]').waitFor();
    assert.equal(await date.getAttribute('datetime'), '2027-01-02');
    assert.equal(await days.locator('[aria-pressed=true]').count(), 1);

    await button('Martes').click();
    await page.getByText('Rutina del martes', { exact: true }).waitFor();
    await button('Añadir ejercicio').click();
    await page.locator('[name=nickname]').fill('Remo T');
    await page.locator('[name=sets]').fill('1');
    await button('Guardar').click();
    await button('Registrar series de Remo T').click();
    await page.locator('#set-weight-0').fill('20');
    await page.locator('#set-reps-0').fill('10');
    await button('Guardar y completar').click();
    await button('Revisar sesión de Remo T').waitFor();

    await page.clock.setFixedTime(new Date('2027-01-03T12:00:00'));
    await page.goto(url);
    assert.deepEqual(await visibleDays(), ['Lun', 'Mar', 'Mié', 'Jue', 'Vie']);
    assert.equal(await date.getAttribute('datetime'), '2027-01-03');
    assert.equal(await days.locator('[aria-pressed=true]').count(), 1);
    await button('Martes').click();
    const upcoming = button('Registrar series de Remo T');
    const reference = upcoming.getByText(/^Referencia del/);
    await reference.waitFor();
    assert.equal(await reference.locator('time').getAttribute('datetime'), '2027-01-02');
    assert.match(await reference.innerText(), /20 kg × 10/);
  }],
  ['reused exercise distinguishes previous values from each completed session', async (page, button) => {
    await button('Lunes').click();
    const trainingDate = await page.locator('.routine-header time').getAttribute('datetime');
    await button('Añadir ejercicio').click();
    await page.locator('[name=nickname]').fill('Remo T');
    await button('Guardar').click();
    const fill = async (weightText, replace = false) => {
      await page.locator('#set-weight-0').fill(weightText);
      await page.locator('#set-reps-0').fill('10');
      if (replace) {
        await page.getByLabel('Opciones de la serie 1', { exact: true }).click();
        await button('Reemplazar 2 series').click();
        await button('Confirmar reemplazo').click();
      } else {
        await button('Copiar a todas las series los valores de la serie 1').click();
      }
    };
    await button('Registrar series de Remo T').click();
    assert.equal(await page.getByText(/^Mejor anterior:/).count(), 0);
    await fill('20');
    await button('Guardar y completar').click();
    await button('Revisar sesión de Remo T').getByText('Registrado: 20 kg × 10', { exact: true }).waitFor();

    await button('Martes').click();
    const reuse = button('Elegir existente');
    await reuse.waitFor();
    const [reuseBox, addBox] = await Promise.all([reuse.boundingBox(), button('Añadir ejercicio').boundingBox()]);
    assert.ok(reuseBox.x < addBox.x && Math.abs(reuseBox.y - addBox.y) <= 1);
    const style = await reuse.evaluate(el => {
      const { backgroundColor, borderTopWidth } = getComputedStyle(el);
      return { backgroundColor, borderTopWidth };
    });
    assert.deepEqual(style, { backgroundColor: 'rgba(0, 0, 0, 0)', borderTopWidth: '0px' });
    await reuse.click();
    await page.getByRole('dialog', { name: 'Elegir ejercicio existente' }).waitFor();
    await page.keyboard.press('ArrowDown');
    await button('Guardar').click();
    const upcoming = button('Registrar series de Remo T');
    const reference = upcoming.getByText(/^Referencia del/);
    await reference.waitFor();
    assert.match(await reference.innerText(), /20 kg × 10/);
    assert.equal(await reference.locator('time').getAttribute('datetime'), trainingDate);
    await upcoming.click();
    const prefill = page.getByText(/^Precargado desde el/);
    assert.equal(await page.locator('#set-weight-0').inputValue(), '20');
    assert.equal(await prefill.count(), 0);
    const summary = page.getByText(/^Mejor anterior:/);
    assert.match(await summary.innerText(), /20 kg × 10.*Igual/s);
    assert.equal(await summary.locator('time').getAttribute('datetime'), trainingDate);
    const history = page.getByText('Historial', { exact: true });
    await history.click();
    const historyList = page.locator('details').filter({ has: history });
    assert.equal(await historyList.locator('details').count(), 0);
    assert.deepEqual(await historyList.getByRole('listitem').allTextContents(), ['20 kg × 10', '20 kg × 10', '20 kg × 10']);
    await history.click();
    await fill('25', true);
    assert.match(await summary.innerText(), /Sube/);
    await button('Guardar y completar').click();
    await button('Revisar sesión de Remo T').getByText('Registrado: 25 kg × 10', { exact: true }).waitFor();
    await button('Revisar sesión de Remo T').click();
    await page.getByRole('dialog', { name: 'Corregir sesión' }).waitFor();
    assert.equal(await prefill.count(), 0);
    await fill('30', true);
    await button('Guardar corrección').click();
    await button('Revisar sesión de Remo T').getByText('Registrado: 30 kg × 10', { exact: true }).waitFor();

    await button('Lunes').click();
    await button('Revisar sesión de Remo T').getByText('Registrado: 20 kg × 10', { exact: true }).waitFor();
    await button('Revisar sesión de Remo T').click();
    assert.equal(await page.locator('#set-weight-0').inputValue(), '20');
  }],
  ['routine edit mode uses the exercise cards and exits back to logging', async (page, button) => {
    await button('Martes').click();
    await button('Añadir ejercicio').click();
    await page.locator('[name=nickname]').fill('Polea alta');
    await button('Guardar').click();
    await button('Registrar series de Polea alta').waitFor();
    assert.equal(await button('Elegir existente').count(), 0);
    await button('Editar rutina').click();
    const done = button('Listo');
    assert.equal(await done.getAttribute('aria-pressed'), 'true');
    const row = page.getByRole('list', { name: 'Ejercicios del martes' }).getByRole('button', { name: 'Editar Polea alta' });
    await row.click();
    await page.getByRole('dialog', { name: 'Editar ejercicio', exact: true }).waitFor();
    await button('Cancelar').click();
    assert.equal(await row.evaluate(el => el === document.activeElement), true);
    await done.click();
    await button('Registrar series de Polea alta').click();
    await page.getByRole('dialog', { name: 'Registrar series', exact: true }).waitFor();
  }],
  ['the settings gear has an accessible name and opens settings', async (page) => {
    const gear = page.getByRole('link', { name: 'Ajustes', exact: true });
    await gear.waitFor();
    assert.equal(await gear.locator('svg').count(), 1);
    assert.equal((await gear.innerText()).trim(), '');
    await gear.click();
    await page.getByRole('heading', { name: 'Copias de seguridad' }).waitFor();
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
    assert.ok((await add.boundingBox()).x < 80);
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
