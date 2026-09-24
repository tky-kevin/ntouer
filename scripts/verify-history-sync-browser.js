// Run against a fresh preview session. All academic responses are synthetic.
async function verify(page) {
  let calls = [],
    active = 0,
    maxActive = 0,
    mode = 'ok';
  let snapshot, history;
  await page.route('**/api/v1/**', async (route) => {
    const path = route.request().url().split('/api/v1/')[1];
    calls.push(path);
    const reply = (data, status = 200) =>
      route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(data) });
    if (path === 'auth/session')
      return reply({ data: { authenticated: true, profileId: 'qa-batch' } });
    active++;
    maxActive = Math.max(maxActive, active);
    try {
      if (path.startsWith('sync?')) {
        const section = path.split('=')[1];
        return await reply({ data: { ...snapshot, profileId: 'qa-batch', section } });
      }
      if (path.startsWith('calendar?'))
        return await reply({
          data: {
            section: 'calendar',
            term: { id: decodeURIComponent(path.split('=')[1]), start: null, end: null },
            calendar: { status: 'available', excludedDates: [] },
            calendarEvents: [],
          },
        });
      if (path.startsWith('timetable?')) {
        const term = decodeURIComponent(path.split('=')[1]);
        await page.waitForTimeout(700);
        if (mode === 'limit')
          return await reply(
            {
              error: { code: 'RATE_LIMITED', message: '請稍後再試' },
              requestId: 'qa-history-limit',
            },
            429,
          );
        return await reply({
          data: {
            ...history,
            profileId: mode === 'account-change' ? 'another-account' : 'qa-batch',
            term: { id: term, start: null, end: null },
          },
        });
      }
      throw Error('Unexpected ' + path);
    } finally {
      active--;
    }
  });
  await page.goto('http://127.0.0.1:4173');
  snapshot = await page.evaluate(async () => {
    const c = {
      id: 'C:A-2-13:10',
      code: 'C',
      title: '範例課程',
      teacher: '教師',
      room: 'R101',
      credits: 3,
      day: 2,
      start: '13:10',
      end: '16:00',
    };
    const snapshot = {
      source: 'ntou',
      referenceDate: '2026-09-16',
      term: { id: '115-1', start: null, end: null },
      courses: [c],
      enrolledCourses: [{ ...c, id: 'C:A' }],
      gradeTerms: { '115-1': [], '114-1': [], '113-2': [] },
      gradesStatus: 'available',
      calendarEvents: [],
      timetable: { status: 'available', ignoredCells: 0, reconciledCells: 0 },
    };
    const workspace = {
      version: 1,
      owner: 'qa-batch',
      snapshot,
      edits: {},
      courses: [],
      events: [],
      timetables: { '114-1': { ...snapshot, term: { id: '114-1', start: null, end: null } } },
    };
    const db = await new Promise((resolve) => {
      const r = indexedDB.open('ntouer-local');
      r.onsuccess = () => resolve(r.result);
    });
    await new Promise((resolve) => {
      const tx = db.transaction('records', 'readwrite');
      tx.objectStore('records').put(workspace, 'workspace:qa-batch');
      tx.objectStore('records').put('qa-batch', 'active-owner');
      tx.oncomplete = resolve;
    });
    db.close();
    sessionStorage.clear();
    return snapshot;
  });
  history = { ...snapshot };
  await page.reload();
  await page.getByRole('navigation').getByRole('button', { name: '課表', exact: true }).click();
  if (calls.some((p) => p !== 'auth/session')) throw Error('Reload fetched data');
  await page.getByLabel('課表學期').selectOption('113-2');
  await page.getByText('到設定選擇「更新資料」。', { exact: true }).waitFor();
  if (calls.some((p) => p !== 'auth/session')) throw Error('Uncached semester triggered a request');
  if (await page.getByRole('button', { name: /重新取得|取得此學期課表/ }).count())
    throw Error('Independent semester request remains');
  calls = [];
  await ui.refresh(page);
  await page.waitForFunction(() => document.querySelector('.sync-percent'));
  await page.getByRole('progressbar', { name: '讀取學期課表', exact: true }).waitFor();
  if (await page.locator('.timetable').count())
    throw Error('Missing history renders a blank table while loading');
  await page.getByLabel('課表學期').selectOption('114-1');
  if (await page.locator('.primary-loading').count())
    throw Error('Background refresh hides cached history');
  await page.getByRole('navigation').getByRole('button', { name: '成績', exact: true }).click();
  await page.getByRole('navigation').getByRole('button', { name: '課表', exact: true }).click();
  await page.waitForFunction(() => !document.querySelector('.sync-percent'));
  if (maxActive !== 1) throw Error('Concurrent school queries');
  const historyCalls = calls.filter((p) => p.startsWith('timetable?'));
  if (
    historyCalls.length !== 2 ||
    !historyCalls[0].includes('114-1') ||
    !historyCalls[1].includes('113-2')
  )
    throw Error('Incomplete history ' + JSON.stringify(calls));
  await page.getByLabel('課表學期').selectOption('113-2');
  if (calls.filter((p) => p.startsWith('timetable?')).length !== 2)
    throw Error('Synced history not cached');
  for (const [width, height] of [
    [399, 799],
    [1366, 900],
  ]) {
    await page.setViewportSize({ width, height });
    await page.getByLabel('課表學期').selectOption('114-1');
    await page.getByLabel('課表學期').selectOption('113-2');
    await page.screenshot({ path: `output/batch-only-${width}.png` });
    if (calls.filter((p) => p.startsWith('timetable?')).length !== 2)
      throw Error('Semester switch made a request');
  }
  await page.getByRole('button', { name: '開啟設定' }).click();
  const duration = await page
    .locator('dialog')
    .evaluate((el) => el.getAnimations().map((a) => a.effect.getTiming().duration));
  if (!duration.includes(280)) throw Error('Unexpected modal timing ' + duration);
  await page.getByRole('button', { name: '關閉', exact: true }).click();
  await page.locator('dialog').waitFor({ state: 'hidden' });
  calls = [];
  mode = 'limit';
  await ui.refresh(page);
  await page.getByRole('dialog', { name: '無法完成操作' }).waitFor();
  if (calls.filter((p) => p.startsWith('timetable?')).length !== 1)
    throw Error('Limit did not stop history');
  await page.getByRole('button', { name: '知道了' }).click();
  await page.getByLabel('課表學期').selectOption('113-2');
  if ((await page.locator('.course-block').count()) !== 1) throw Error('Failure cleared cache');
  mode = 'account-change';
  calls = [];
  await ui.refresh(page);
  await page.getByRole('dialog', { name: '無法完成操作' }).waitFor();
  await page.getByText('登入帳號已變更或無法確認，已停止同步。請重新登入要使用的帳號。').waitFor();
  if (calls.filter((p) => p.startsWith('timetable?')).length !== 1 || calls.includes('auth/login'))
    throw Error('Account change continued sync or automatically logged in');
  const owner = await page.evaluate(async () => {
    const db = await new Promise((resolve) => {
      const request = indexedDB.open('ntouer-local');
      request.onsuccess = () => resolve(request.result);
    });
    const result = await new Promise((resolve) => {
      const request = db.transaction('records').objectStore('records').get('active-owner');
      request.onsuccess = () => resolve(request.result);
    });
    db.close();
    return result;
  });
  if (owner !== 'qa-batch') throw Error('Sync changed the active workspace');
  await page.getByRole('button', { name: '知道了' }).click();
  await page.locator('dialog').waitFor({ state: 'hidden' });
  await page.context().setOffline(true);
  try {
    await page.getByLabel('課表學期').selectOption('113-2');
    if ((await page.locator('.course-block').count()) !== 1)
      throw Error('Offline cache unavailable');
  } finally {
    await page.context().setOffline(false);
  }
  return {
    sequential: true,
    allTermsCached: true,
    noRefreshSync: true,
    backgroundNavigation: true,
    limitStops: true,
    accountChangeStops: true,
    offlineCachePreserved: true,
    semesterSwitchIsLocal: true,
    modalEnter: duration,
  };
}
