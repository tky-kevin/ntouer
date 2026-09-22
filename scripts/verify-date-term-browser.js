// Synthetic data only. Covers date lifecycle, term replacement and damaged local data.
async function verify(page) {
  const failures = [];
  page.on('pageerror', (error) => failures.push(error.message));
  const calls = [];
  let mode = 'no-records';
  const term = { id: '115-1', start: null, end: null };
  const course = {
    id: 'c',
    code: 'C',
    title: '舊教務課程',
    room: '',
    teacher: '',
    day: 2,
    start: '09:00',
    end: '10:00',
    credits: 2,
  };
  const snapshot = {
    source: 'ntou',
    profileId: 'qa-date',
    referenceDate: '2026-09-01',
    term,
    courses: [course],
    calendarEvents: [],
    gradeTerms: { '114-1': [{ title: '保留成績', type: '必修', credits: 2, score: 85 }] },
    calendar: {
      status: 'available',
      delivery: 'verified-copy',
      checkedAt: '2026-09-01T00:00:00Z',
      sourceUrl: 'https://example.org/calendar',
      excludedDates: [],
    },
  };
  const workspace = {
    version: 1,
    owner: 'qa-date',
    snapshot,
    edits: {},
    events: [],
    courses: [{ ...course, id: '113-1:custom', code: 'CUSTOM', title: '舊學期自訂課程' }],
  };
  await page.route('**/api/v1/**', (route) => {
    const path = route.request().url().split('/api/v1/')[1];
    calls.push(path);
    const reply = (data) =>
      route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({ data, requestId: 'qa-dto' }),
      });
    if (path === 'auth/session') return reply({ authenticated: true, profileId: 'qa-date' });
    if (path === 'sync?section=grades')
      return reply({
        section: 'grades',
        profileId: 'qa-date',
        gradeTerms: mode === 'invalid' ? null : {},
        gradesStatus: 'no_records_returned',
      });
    if (path === 'sync?section=courses')
      return reply({
        section: 'courses',
        profileId: 'qa-date',
        term: { ...term, id: '115-2' },
        courses: [],
      });
    if (path.startsWith('calendar?'))
      return reply({
        section: 'calendar',
        term: { ...term, id: decodeURIComponent(path.split('=')[1]) },
        calendarEvents: [],
        calendar: snapshot.calendar,
      });
    if (path.startsWith('timetable?'))
      return reply({
        profileId: 'qa-date',
        term: { ...term, id: decodeURIComponent(path.split('=')[1]) },
        courses: [],
        calendarEvents: [],
      });
    throw Error('Unexpected request ' + path);
  });
  await page.clock.setFixedTime(new Date('2026-09-22T23:59:59+08:00'));
  await page.goto('http://127.0.0.1:4173');
  await page.getByRole('heading', { name: '海大人', exact: true }).waitFor();
  const save = async (value) =>
    page.evaluate(async (value) => {
      const db = await new Promise((resolve) => {
        const r = indexedDB.open('ntouer-local');
        r.onsuccess = () => resolve(r.result);
      });
      await new Promise((resolve) => {
        const tx = db.transaction('records', 'readwrite');
        tx.objectStore('records').put(value, 'workspace:qa-date');
        tx.objectStore('records').put('qa-date', 'active-owner');
        tx.oncomplete = resolve;
      });
      db.close();
      sessionStorage.clear();
      sessionStorage.setItem('ntouer.views.v1:qa-date:home.date', JSON.stringify('2026-09-01'));
      sessionStorage.setItem('ntouer.views.v1:qa-date:timetable.term', JSON.stringify('112-1'));
      localStorage.setItem(
        'ntouer.preferences.v1',
        JSON.stringify({ countdowns: ['removed-event'], primary: 'removed-event' }),
      );
    }, value);
  const nav = (name) =>
    page.getByRole('navigation').getByRole('button', { name, exact: true }).click();
  for (const [width, height] of [
    [1366, 900],
    [399, 799],
  ]) {
    await page.setViewportSize({ width, height });
    await save(workspace);
    await page.reload();
    await page.getByRole('heading', { name: '海大人', exact: true }).waitFor();
    const callCount = calls.length;
    await nav('行事曆');
    await page.locator('.calendar-date-cell.is-today[aria-label^="2026-09-22"]').waitFor();
    await page.clock.setFixedTime(new Date('2026-09-23T00:00:01+08:00'));
    await page.evaluate(() => window.dispatchEvent(new Event('pageshow')));
    await page
      .locator('.calendar-date-cell.is-today[aria-label^="2026-09-23"][aria-pressed="true"]')
      .waitFor();
    await page.getByRole('button', { name: '上一個月', exact: true }).click();
    await page.clock.setFixedTime(new Date('2026-09-28T12:00:00+08:00'));
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await page.getByRole('heading', { name: '2026 年 8 月', exact: true }).waitFor();
    await page.getByRole('button', { name: '本月', exact: true }).click();
    await page
      .locator('.calendar-date-cell.is-today[aria-label^="2026-09-28"][aria-pressed="true"]')
      .waitFor();
    if (calls.length !== callCount) throw Error('Clock caused a network request');
    await nav('課表');
    if ((await page.getByLabel('課表學期').inputValue()) !== '115-1')
      throw Error('Invalid stored term not reconciled');
    await page.getByRole('button', { name: '下一週', exact: true }).click();
    await page.getByRole('button', { name: '10/05', exact: true }).click();
    await page.getByRole('button', { name: '本週', exact: true }).waitFor();
    if ((await page.locator('.week-label.is-today strong').textContent()) !== '28')
      throw Error('Return to this week used an old reference date');
    await page.getByLabel('課表學期').selectOption('113-1');
    await page.getByText('此學期僅有自訂課程，尚未取得教務課表。').waitFor();
    await page.getByRole('button', { name: '新增課程', exact: true }).click();
    await page.getByRole('dialog').waitFor();
    await page.keyboard.press('Escape');
    await page.getByRole('dialog').waitFor({ state: 'hidden' });
    await page.context().setOffline(true);
    await page.getByText('舊學期自訂課程', { exact: true }).last().waitFor();
    await page.locator('.course-block').first().click();
    await page.getByLabel('課程備註').fill('跨學期離線備註');
    await page.getByRole('button', { name: '儲存課程', exact: true }).click();
    await page.locator('dialog').waitFor({ state: 'hidden' });
    await page.locator('.course-block').first().click();
    if ((await page.getByLabel('課程備註').inputValue()) !== '跨學期離線備註')
      throw Error('Custom-only historical term edit lost');
    await page.keyboard.press('Escape');
    await page.locator('dialog').waitFor({ state: 'hidden' });
    await page.context().setOffline(false);
    await nav('成績');
    await page.getByRole('button', { name: '更新資料', exact: true }).click();
    await page.getByRole('dialog', { name: '無法完成操作' }).waitFor();
    await page.getByRole('button', { name: '知道了', exact: true }).click();
    await page.getByRole('rowheader', { name: /保留成績/ }).waitFor();
    await page.getByText(/以下保留上次保存的資料/).waitFor();
    await page.reload();
    await page.getByRole('rowheader', { name: /保留成績/ }).waitFor();
    mode = 'invalid';
    await page.getByRole('button', { name: '更新資料', exact: true }).click();
    await page.getByRole('dialog', { name: '無法完成操作' }).waitFor();
    await page.getByText('錯誤資訊', { exact: true }).click();
    await page.getByText('qa-dto', { exact: false }).waitFor();
    await page.getByRole('button', { name: '知道了', exact: true }).click();
    await page.getByRole('rowheader', { name: /保留成績/ }).waitFor();
    mode = 'no-records';
    await nav('行事曆');
    await page
      .locator('[data-calendar-status]')
      .filter({ hasText: '校曆使用已驗證副本' })
      .waitFor();
    if (!(await page.locator('[data-calendar-status]').innerText()).includes('2026年9月1日'))
      throw Error('Original calendar check date lost');
    await page.locator('dialog').waitFor({ state: 'hidden' });
    await page.evaluate(() =>
      Promise.all(
        document
          .getAnimations()
          .filter((a) => a.effect?.getComputedTiming().endTime !== Infinity)
          .map((a) => a.finished.catch(() => {})),
      ),
    );
    await page.screenshot({ path: `output/playwright/date-term-${width}.png` });
    const prefs = await page.evaluate(() =>
      JSON.parse(localStorage.getItem('ntouer.preferences.v1')),
    );
    if (prefs.countdowns.join() !== 'removed-event' || prefs.primary !== 'removed-event')
      throw Error('Saved countdown changed');
    const invalid = structuredClone(workspace);
    invalid.snapshot.calendar.excludedDates = false;
    await save(invalid);
    await page.reload();
    await page.getByRole('heading', { name: '恢復本機資料' }).waitFor();
    if (await page.getByRole('dialog').count())
      await page.getByRole('button', { name: '知道了', exact: true }).click();
    await page.locator('dialog').waitFor({ state: 'hidden' });
    await page.screenshot({ path: `output/playwright/recovery-${width}.png` });
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: '匯出 JSON', exact: true }).click();
    await (await download).saveAs(`output/playwright/recovery-${width}.json`);
    const backup = { format: 'ntouer-backup', version: 1, workspace, preferences: null };
    await page.getByLabel('匯入 JSON', { exact: true }).setInputFiles({
      name: 'invalid.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify({ ...backup, workspace: invalid })),
    });
    await page.getByRole('dialog', { name: '無法完成操作' }).waitFor();
    await page.getByRole('button', { name: '知道了', exact: true }).click();
    await page.locator('dialog').waitFor({ state: 'hidden' });
    if (await page.getByRole('button', { name: '確認取代並重新載入' }).count())
      throw Error('Invalid import reached confirmation');
    await page.getByLabel('匯入 JSON', { exact: true }).setInputFiles({
      name: 'repair.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(backup)),
    });
    await page.getByRole('button', { name: '確認取代並重新載入' }).click();
    await page.getByRole('heading', { name: '海大人', exact: true }).waitFor();
    if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth))
      throw Error('Layout overflow');
    await page.clock.setFixedTime(new Date('2026-09-22T23:59:59+08:00'));
  }
  if (failures.length) throw Error(failures.join('; '));
  return {
    desktopAndMobile: true,
    clock: true,
    customTerms: true,
    noRecordGrades: true,
    invalidApi: true,
    recovery: true,
  };
}
