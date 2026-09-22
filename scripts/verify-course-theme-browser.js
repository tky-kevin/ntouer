// Synthetic data only. Run against a fresh preview browser session.
async function verify(page) {
  let requests = 0;
  await page.route('**/api/v1/**', async (route) => {
    const path = route.request().url().split('/api/v1/')[1];
    if (path === 'auth/session')
      return route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({ data: { authenticated: true, profileId: 'qa-audit' } }),
      });
    if (path.startsWith('timetable?')) {
      requests++;
      await page.waitForTimeout(250);
      throw Error('Unexpected school request');
    }
    throw Error('Unexpected API ' + path);
  });
  await page.goto('http://127.0.0.1:4173');
  await page.evaluate(async () => {
    const enrolled = [
      { id: 'C:A', code: 'C', title: '範例連堂課程', teacher: '範例教師', credits: 3 },
      { id: 'D:A', code: 'D', title: '範例通識課程', teacher: '範例教師', credits: 2 },
    ];
    const courses = ['13:10', '14:10', '15:10'].map((start, i) => ({
      ...enrolled[0],
      id: 'C:A-2-' + start,
      day: 2,
      start,
      end: ['14:00', '15:00', '16:00'][i],
      room: i === 1 ? 'ROOM-B' : 'ROOM-A',
    }));
    const snapshot = {
      source: 'ntou',
      referenceDate: '2026-09-16',
      term: { id: '115-1', start: null, end: null },
      courses,
      enrolledCourses: enrolled,
      gradeTerms: { '114-1': [] },
      calendarEvents: [],
      timetable: { status: 'available', ignoredCells: 0, reconciledCells: 0 },
    };
    const table = { ...snapshot, term: { id: '114-1', start: null, end: null } };
    const workspace = {
      version: 1,
      owner: 'qa-audit',
      snapshot,
      edits: {},
      courses: [],
      events: [],
      timetables: { '114-1': table },
    };
    const db = await new Promise((resolve) => {
      const r = indexedDB.open('ntouer-local');
      r.onsuccess = () => resolve(r.result);
    });
    await new Promise((resolve) => {
      const tx = db.transaction('records', 'readwrite');
      tx.objectStore('records').put(workspace, 'workspace:qa-audit');
      tx.objectStore('records').put('qa-audit', 'active-owner');
      tx.oncomplete = resolve;
    });
    db.close();
    sessionStorage.clear();
    return table;
  });
  await page.reload();
  await page.getByRole('navigation').getByRole('button', { name: '課表', exact: true }).click();
  await page.getByLabel('課表學期').selectOption('114-1');
  if (requests) throw Error('Cached selection fetched automatically');

  for (const [width, height] of [
    [399, 799],
    [1366, 900],
  ]) {
    await page.setViewportSize({ width, height });
    for (const accent of ['#ffbd59', '#a2b77c']) {
      await page.evaluate(
        (accent) => document.documentElement.style.setProperty('--accent', accent),
        accent,
      );
      const expected = await page.evaluate(() => {
        const el = document.createElement('i');
        el.style.color = 'var(--accent)';
        document.body.append(el);
        const c = getComputedStyle(el).color;
        el.remove();
        return c;
      });
      if (
        (await page
          .locator('.course-block strong')
          .first()
          .evaluate((el) => getComputedStyle(el).color)) !== expected
      )
        throw Error('Default course did not follow theme');
    }
  }
  await page.locator('.course-block').first().click();
  if (!(await page.getByRole('checkbox', { name: '跟隨主題' }).isChecked()))
    throw Error('Default not automatic');
  await page.getByLabel('課程備註').fill('只更新備註');
  await page.getByRole('button', { name: '儲存課程', exact: true }).click();
  await page.locator('.course-block').first().click();
  if (!(await page.getByRole('checkbox', { name: '跟隨主題' }).isChecked()))
    throw Error('Note pinned color');
  await page.getByLabel('課程顏色', { exact: true }).fill('#aa6699');
  await page.getByRole('button', { name: '儲存課程', exact: true }).click();
  await page.locator('dialog').waitFor({ state: 'hidden' });
  await page.evaluate(() => document.documentElement.style.setProperty('--accent', '#ffbd59'));
  await page.waitForFunction(
    () =>
      getComputedStyle(document.querySelector('.course-block strong')).color ===
      'rgb(170, 102, 153)',
  );
  await page.locator('.course-block').first().click();
  await page.getByRole('checkbox', { name: '跟隨主題' }).check();
  await page.getByRole('button', { name: '儲存課程', exact: true }).click();
  await page.locator('dialog').waitFor({ state: 'hidden' });
  if (await page.getByText('點課程看詳情', { exact: true }).count())
    throw Error('Old hint retained');
  const add = page.getByRole('button', { name: '新增課程', exact: true });
  if ((await add.textContent()).trim()) throw Error('Add course not icon only');
  await add.click();
  await page.getByRole('dialog').getByRole('button', { name: '新增課程', exact: true }).waitFor();
  await page.getByRole('button', { name: '關閉', exact: true }).click();
  await page.locator('dialog').waitFor({ state: 'hidden' });
  await page.setViewportSize({ width: 399, height: 799 });
  await page.screenshot({ path: 'output/timetable-clean.png' });
  return {
    themeSwitch: true,
    notePreservesDefault: true,
    customColorPreserved: true,
    restoreDefault: true,
    requests,
  };
}
