// Fresh browser session; npm run preview on port 4173. Synthetic data only.
// playwright-cli run-code --filename scripts/verify-view-state-browser.js
async function verify(page) {
  await page.clock.setFixedTime(new Date('2026-09-23T12:00:00+08:00'));
  const calls = [];
  await page.route('**/api/v1/**', (route) => {
    calls.push(route.request().url());
    return route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({ data: { authenticated: false }, requestId: 'qa' }),
    });
  });
  await page.goto('http://127.0.0.1:4173');
  await page.evaluate(async () => {
    const courses = [1, 2, 5].map((day) => ({
      id: 'c' + day,
      code: 'c' + day,
      title: '一般課程' + day,
      room: 'R101',
      teacher: '測試教師',
      day,
      start: '09:10',
      end: '11:00',
      credits: 2,
    }));
    const grades = Array.from({ length: 30 }, (_, i) => ({
      title: '測試成績 ' + i,
      credits: 2,
      score: 70 + (i % 20),
      type: '選修',
    }));
    const snapshot = {
      source: 'ntou',
      referenceDate: '2026-09-23',
      term: { id: '115-1', start: '2026-09-01', end: '2027-01-31' },
      courses,
      enrolledCourses: courses,
      gradeTerms: { '115-1': grades, '114-1': grades },
      gradesStatus: 'available',
      calendar: { status: 'available', excludedDates: ['2026-09-25'] },
      calendarEvents: [
        {
          id: 'holiday',
          title: '中秋節（放假）',
          date: '2026-09-25',
          start: '',
          end: '',
          room: '',
          category: '校務',
          description: '',
        },
      ],
      timetable: { status: 'available', ignoredCells: 0, reconciledCells: 0 },
    };
    const workspace = {
      version: 1,
      owner: 'local',
      snapshot,
      courses: [],
      events: [],
      edits: {},
      timetables: { '114-1': { ...snapshot, term: { id: '114-1', start: null, end: null } } },
    };
    const db = await new Promise((resolve) => {
      const r = indexedDB.open('ntouer-local');
      r.onsuccess = () => resolve(r.result);
    });
    await new Promise((resolve) => {
      const tx = db.transaction('records', 'readwrite');
      tx.objectStore('records').put(workspace, 'workspace:local');
      tx.objectStore('records').put('local', 'active-owner');
      tx.oncomplete = resolve;
    });
    db.close();
    sessionStorage.clear();
  });
  await page.reload();
  await page.waitForTimeout(300);
  await page.setViewportSize({ width: 399, height: 799 });
  const nav = (name) =>
    page.getByRole('navigation').getByRole('button', { name, exact: true }).click();
  await nav('課表');
  await page.getByRole('note', { name: '2026-09-25 中秋節（放假），全天停課' }).waitFor();
  if (await page.getByRole('button', { name: /星期五 一般課程5/ }).count())
    throw Error('Holiday still has a lesson');
  await page
    .locator('main')
    .evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished.catch(() => {}))));
  await page.screenshot({ path: 'output/holiday-mobile.png' });
  await page.setViewportSize({ width: 1366, height: 900 });
  await page.screenshot({ path: 'output/holiday-desktop.png' });
  await page.setViewportSize({ width: 399, height: 799 });
  await page.getByRole('button', { name: '展開空白時段／週末' }).click();
  await page.getByRole('button', { name: '下一週', exact: true }).click();
  await nav('成績');
  await page.getByLabel('成績學期').selectOption('114-1');
  await page
    .getByRole('group', { name: '圖表指標' })
    .getByRole('button', { name: 'GPA', exact: true })
    .click();
  await page.evaluate(() => window.scrollTo(0, 650));
  await page.waitForTimeout(150);
  const gradeScroll = await page.evaluate(() => window.scrollY);
  await nav('課表');
  if ((await page.getByRole('button', { name: '摺疊空白時段' }).count()) !== 1)
    throw Error('Expansion lost');
  await page.getByRole('button', { name: '09/28', exact: true }).waitFor();
  await page.getByLabel('課表學期').selectOption('114-1');
  await nav('成績');
  if (
    (await page.getByLabel('成績學期').inputValue()) !== '114-1' ||
    (await page
      .getByRole('group', { name: '圖表指標' })
      .getByRole('button', { name: 'GPA', exact: true })
      .getAttribute('aria-pressed')) !== 'true'
  )
    throw Error('Grade state lost');
  if (Math.abs((await page.evaluate(() => window.scrollY)) - gradeScroll) > 2)
    throw Error('Grade scroll not restored ' + (await page.evaluate(() => window.scrollY)));
  await page.reload();
  await page.waitForTimeout(400);
  if ((await page.getByRole('heading', { name: '成績', exact: true }).count()) !== 1)
    throw Error('View lost on reload');
  if (Math.abs((await page.evaluate(() => window.scrollY)) - gradeScroll) > 2)
    throw Error('Reload scroll lost ' + (await page.evaluate(() => window.scrollY)));
  await nav('課表');
  if ((await page.getByLabel('課表學期').inputValue()) !== '114-1')
    throw Error('Timetable term lost');
  if (await page.getByRole('note').count())
    throw Error('Historical recurring view incorrectly has holidays');
  await nav('行事曆');
  await page.getByRole('button', { name: '週', exact: true }).click();
  await page.getByRole('button', { name: '日曆分類' }).click();
  await page.getByRole('checkbox', { name: '課程', exact: true }).uncheck();
  await page.getByRole('button', { name: '下一週', exact: true }).click();
  await page.locator('.week-timeline').evaluate((el) => {
    el.scrollTop = 500;
    el.scrollLeft = 120;
  });
  await page.waitForTimeout(100);
  await nav('首頁');
  await nav('行事曆');
  if (
    (await page.getByRole('button', { name: '週', exact: true }).getAttribute('aria-pressed')) !==
      'true' ||
    (await page.getByRole('checkbox', { name: '課程', exact: true }).isChecked())
  )
    throw Error('Calendar state lost');
  const hours = await page.locator('.week-timeline').evaluate((el) => el.scrollTop);
  const horizontal = await page.locator('.week-timeline').evaluate((el) => el.scrollLeft);
  if (hours !== 500 || horizontal !== 120) throw Error('Time axis lost ' + hours);
  if (calls.some((url) => !url.includes('/auth/session')))
    throw Error('State restoration triggered sync');
  await page.getByRole('button', { name: '開啟設定' }).click();
  await page.getByRole('button', { name: '刪除本機資料', exact: true }).click();
  await page.getByRole('button', { name: '確認刪除本機資料', exact: true }).click();
  await page.getByRole('heading', { name: '首頁', exact: true }).waitFor();
  await page.waitForTimeout(200);
  const restored = await page.evaluate(() => ({
    view: sessionStorage.getItem('ntouer.views.v1:local:view'),
    metric: sessionStorage.getItem('ntouer.views.v1:local:grades.metric'),
    scroll: window.scrollY,
  }));
  if (restored.view !== '"home"' || restored.metric !== null || restored.scroll !== 0)
    throw Error('Clear restored stale state ' + JSON.stringify(restored));
  return {
    holiday: true,
    gradeScroll,
    hours,
    reloadRestores: true,
    termWeekFiltersMetricRetained: true,
    noSync: true,
  };
}
