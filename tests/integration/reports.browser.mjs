import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { pathToFileURL } from 'node:url';

const { TRACKER_PREVIEW_URL: url, TRACKER_BROWSER_DRIVER: driver, TRACKER_CHROMIUM: executablePath, REPORTS_CAPTURES: capture } = process.env;
assert.ok(url && driver && executablePath, 'Set the three TRACKER_* settings for the local production preview');
const { chromium, devices } = await import(pathToFileURL(driver).href);

test('reports match the mobile layout, read real dates and remain usable on an offline direct load', async () => {
  const browser = await chromium.launch({ executablePath });
  try {
    const context = await browser.newContext({ ...devices['Pixel 7'], viewport: { width: 390, height: 844 } });
    const page = await context.newPage();
    page.setDefaultTimeout(7000);
    await page.clock.setFixedTime(new Date(2027, 0, 13, 12));
    await page.goto(url);
    await page.getByText('Disponible sin conexión', { exact: true }).waitFor();
    await page.getByRole('link', { name: 'Reportes' }).click();
    await page.getByText('Ningún entrenamiento registrado este mes.').waitFor();
    await page.getByRole('link', { name: 'Volver a Rutina' }).click();
    await page.evaluate(async () => {
      const db = await new Promise((resolve, reject) => {
        const request = indexedDB.open('training-tracker');
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      const tx = db.transaction(['workouts', 'exerciseLogs', 'exercises'], 'readwrite');
      const records = [
        ['2026-12-14', 35, 8], ['2026-12-16', 35, 8], ['2026-12-18', 35, 8],
        ['2026-12-21', 35, 8], ['2026-12-23', 35, 10], ['2026-12-25', 35, 9],
        ['2026-12-28', 35, 9], ['2026-12-30', 37.5, 8], ['2027-01-02', 37.5, 8],
        ['2027-01-04', 38, 8], ['2027-01-06', 40, 8], ['2027-01-08', 40, 8],
        ['2027-01-11', 40, 9], ['2027-01-13', 40, 10]
      ];
      for (const id of ['polea', 'press']) {
        const fixture = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+b7uoAAAAASUVORK5CYII=';
        const thumbnail = id === 'press' ? new Blob([Uint8Array.from(atob(fixture), c => c.charCodeAt(0))], { type: 'image/png' }) : null;
        tx.objectStore('exercises').put({ id, nickname: id === 'polea' ? 'Polea al pecho' : 'Press',
          unit: 'kg', stepMilli: 2500, setupNotes: '', thumbnail, photoId: null, crop: null, createdAt: 1, updatedAt: 1 });
      }
      for (const [date, weight, reps] of records) {
        tx.objectStore('workouts').put({ id: date, localDate: date, routineWeekday: 5, startedAt: 1, updatedAt: 1 });
        tx.objectStore('exerciseLogs').put({ workoutId: date, exerciseId: ['2027-01-02','2027-01-04','2027-01-08','2027-01-11'].includes(date) ? 'press' : 'polea',
          completedAt: 1, updatedAt: 1, plannedSets: 3, sets: [{ weightMilli: weight * 1000, reps, unit: 'kg' }], comparisonBaseline: null });
      }
      await new Promise((resolve, reject) => { tx.oncomplete = resolve; tx.onerror = () => reject(tx.error); });
      db.close();
    });
    await page.getByRole('link', { name: 'Reportes' }).click();
    await page.getByRole('heading', { name: 'Reportes', exact: true }).waitFor();
    await page.getByText('4 semanas de racha').waitFor();
    await page.getByText('2 de 3 días', { exact: true }).waitFor();
    await page.getByText(/2 reps más que el 6 ene/).waitFor();
    const checkLayout = async () => {
      await page.evaluate(() => document.fonts.ready);
      const geometry = await page.evaluate(() => ({
        width: document.documentElement.clientWidth, content: document.documentElement.scrollWidth,
        header: document.querySelector('.report h1').getBoundingClientRect().bottom,
        returnLink: document.querySelector('.report .back').getBoundingClientRect().top,
        calendar: document.querySelector('.calendar').getBoundingClientRect().top,
        streak: document.querySelector('.week').getBoundingClientRect().top,
        chart: document.querySelector('.chart').getBoundingClientRect().top
      }));
      assert.equal(geometry.width, geometry.content);
      assert.ok(geometry.calendar < geometry.streak && geometry.streak < geometry.chart);
      assert.equal(geometry.returnLink >= geometry.header, geometry.width <= 350);
    };
    await checkLayout();
    if (capture) await page.screenshot({ path: `${capture}/390x844.png`, fullPage: true, scale: 'css' });
    await page.setViewportSize({ width: 320, height: 740 });
    await checkLayout();
    if (capture) await page.screenshot({ path: `${capture}/320x740.png`, fullPage: true, scale: 'css' });
    await page.evaluate(() => { document.documentElement.style.fontSize = '200%'; });
    await checkLayout();
    await page.evaluate(() => { document.documentElement.style.fontSize = ''; });

    const saturday = page.getByRole('button', { name: /^Sábado.*2, día entrenado$/i });
    await saturday.press('Enter');
    assert.equal(await saturday.getAttribute('aria-pressed'), 'true');
    await page.locator('.day-detail summary').click();
    await page.getByText('37,5 kg × 8 reps', { exact: false }).first().waitFor();
    await page.getByText('Ver series de la gráfica').click();
    assert.equal(await page.locator('.series-list li').filter({ hasText: '14 dic' }).count(), 0);
    await page.getByRole('button', { name: '12 semanas' }).click();
    await page.locator('.series-list li').filter({ hasText: '14 dic' }).waitFor();
    await page.getByLabel('Elegir ejercicio. Actual: Polea al pecho', { exact: true }).press('Enter');
    const press = page.getByRole('button', { name: 'Press', exact: true });
    await press.locator('img[src^="blob:"]').waitFor();
    await press.press('Enter');
    assert.equal(await page.locator('.exercise-picker summary').textContent(), 'Press');
    assert.equal(await page.locator('.exercise-picker summary').evaluate(el => el === document.activeElement), true);
    await page.getByText('Opciones de reportes').click();
    await page.getByLabel('Días de entrenamiento por semana').selectOption('4');
    await page.getByText('Racha recalculada con la nueva meta.').waitFor();
    await page.getByText('0 semanas de racha').waitFor();
    await page.getByRole('button', { name: 'Mes anterior' }).click();
    await page.getByRole('heading', { name: 'Diciembre 2026' }).waitFor();
    await context.setOffline(true);
    const offline = await context.newPage();
    offline.setDefaultTimeout(7000);
    await offline.clock.setFixedTime(new Date(2027, 0, 13, 12));
    for (const route of ['/reports', '/reports/', '/reports?from=offline']) {
      const response = await offline.goto(new URL(route, url).href);
      assert.equal(response?.status(), 200);
      assert.equal(response?.fromServiceWorker(), true);
      await offline.getByRole('heading', { name: 'Reportes', exact: true }).waitFor();
    }
    await offline.getByText('2 de 4 días').waitFor();
    await offline.getByText('40 kg × 10 reps', { exact: true }).waitFor();
    await offline.getByRole('link', { name: 'Volver a Rutina' }).click();
    await offline.getByRole('heading', { name: 'Rutina' }).waitFor();
  } finally {
    await browser.close();
  }
});

test('offline logging counts the local day and the weekly goal does not change JSON backups', async () => {
  const browser = await chromium.launch({ executablePath });
  try {
    const context = await browser.newContext({ timezoneId: 'America/New_York' });
    context.setDefaultTimeout(7000);
    const page = await context.newPage();
    const route = (path) => new URL(path, url).href;
    const button = (name) => page.getByRole('button', { name, exact: true });
    await page.clock.setFixedTime(new Date('2027-02-04T04:30:00Z'));
    await page.goto(url);
    await page.getByText('Disponible sin conexión', { exact: true }).waitFor();
    await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller));
    await context.setOffline(true);
    await button('Martes').click();
    await button('Añadir ejercicio').click();
    await page.locator('[name=nickname]').fill('Remo');
    await button('Guardar').click();
    await button('Registrar series de Remo').click();
    await page.locator('#set-weight-0').fill('40');
    await page.locator('#set-reps-0').fill('9');
    await button('Copiar a todas las series los valores de la serie 1').click();
    await button('Guardar y completar').click();
    await button('Revisar sesión de Remo').waitFor();
    const exportBackup = async () => {
      assert.equal((await page.goto(route('/settings')))?.fromServiceWorker(), true);
      const pending = page.waitForEvent('download');
      await button('Exportar JSON').click();
      return readFile(await (await pending).path(), 'utf8');
    };
    const before = await exportBackup();
    const { data: backup, version } = JSON.parse(before);
    assert.equal(version, 1);
    assert.equal(backup.workouts[0].localDate, '2027-02-03');
    assert.equal(backup.workouts[0].routineWeekday, 2);
    await page.goto(route('/reports'));
    const day = page.getByRole('button', { name: /^Miércoles.*3, día entrenado$/i });
    await day.waitFor();
    assert.equal(await day.getAttribute('aria-pressed'), 'true');
    await page.getByText('1 ejercicio · 3 series', { exact: true }).waitFor();
    await page.getByText('Opciones de reportes', { exact: true }).click();
    await page.getByLabel('Días de entrenamiento por semana').selectOption('1');
    await page.getByText('1 semana de racha', { exact: true }).waitFor();
    assert.equal(await exportBackup(), before);
  } finally {
    await browser.close();
  }
});
