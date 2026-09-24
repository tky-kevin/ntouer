// Public updates never request credentials. Synthetic API and local account only.
async function verify(page) {
  let mode = 'success',
    release;
  const calls = [];
  await page.route('**/api/v1/**', async (route) => {
    const url = new URL(route.request().url());
    calls.push(url.pathname);
    if (url.pathname.endsWith('/auth/session'))
      return route.fulfill({ json: { data: { authenticated: false } } });
    if (!url.pathname.endsWith('/calendar')) throw Error('Private request from public sync');
    if (mode === 'offline') return route.abort('internetdisconnected');
    if (mode === 'failure')
      return route.fulfill({
        status: 503,
        json: {
          error: { code: 'UPSTREAM_UNAVAILABLE', message: '校曆暫時無法取得' },
          requestId: 'public-failure',
        },
      });
    if (mode === 'waiting')
      await new Promise((resolve) => {
        release = resolve;
      });
    return route.fulfill({
      json: {
        data: {
          section: 'calendar',
          term: { id: url.searchParams.get('term'), start: '2026-09-01', end: '2027-01-31' },
          calendarEvents: [],
          calendar: { status: 'available', delivery: 'live', excludedDates: [] },
        },
      },
    });
  });
  for (const width of [1366, 399]) {
    await page.setViewportSize({ width, height: width === 399 ? 799 : 900 });
    await page.goto('http://127.0.0.1:4173');
    await page.getByRole('navigation').waitFor();
    await page.evaluate(async () => {
      const db = await new Promise((resolve) => {
        const r = indexedDB.open('ntouer-local');
        r.onsuccess = () => resolve(r.result);
      });
      await new Promise((resolve) => {
        const tx = db.transaction('records', 'readwrite');
        const store = tx.objectStore('records');
        store.clear();
        store.put('public-owner', 'active-owner');
        store.put(
          {
            version: 1,
            owner: 'public-owner',
            edits: {},
            courses: [],
            events: [
              {
                id: 'keep',
                title: '保留個人活動',
                date: '2026-09-16',
                start: '',
                end: '',
                room: '',
                category: '個人',
                description: '',
              },
            ],
          },
          'workspace:public-owner',
        );
        tx.oncomplete = resolve;
      });
      db.close();
    });
    await page.reload();
    await page.getByRole('navigation').waitFor();
    await page.waitForTimeout(150);
    calls.length = 0;
    mode = 'waiting';
    release = undefined;
    await ui.openSettings(page);
    const button = page.getByRole('button', { name: '更新資料', exact: true });
    await button.evaluate((el) => {
      el.click();
      el.click();
    });
    await page.waitForFunction(
      () => document.querySelector('.nav-settings').getAttribute('aria-busy') === 'true',
    );
    for (let i = 0; !release && i < 100; i++) await page.waitForTimeout(20);
    if (!release || calls.length !== 1) throw Error('Public update duplicated or missing');
    await page.screenshot({ path: `output/playwright/public-sync-loading-${width}.png` });
    release();
    await page.waitForFunction(
      () => document.querySelector('.nav-settings').getAttribute('aria-busy') === 'false',
    );
    await page.getByRole('dialog', { name: '設定', exact: true }).waitFor({ state: 'hidden' });
    if (await page.locator('dialog').count()) throw Error('Public sync opened dialog');
    for (const failure of ['failure', 'offline']) {
      mode = failure;
      calls.length = 0;
      await ui.refresh(page);
      await page.getByRole('dialog', { name: '無法完成操作' }).waitFor();
      if (calls.length !== 1 || !calls[0].endsWith('/calendar'))
        throw Error('Public failure requested private data');
      await page.getByRole('button', { name: '知道了', exact: true }).click();
    }
    const preserved = await page.evaluate(async () => {
      const db = await new Promise((resolve) => {
        const r = indexedDB.open('ntouer-local');
        r.onsuccess = () => resolve(r.result);
      });
      const values = await new Promise((resolve) => {
        const tx = db.transaction('records');
        const s = tx.objectStore('records');
        const a = s.get('active-owner'),
          w = s.get('workspace:public-owner');
        tx.oncomplete = () => resolve({ owner: a.result, workspace: w.result });
      });
      db.close();
      return values;
    });
    if (
      preserved.owner !== 'public-owner' ||
      preserved.workspace.events[0].id !== 'keep' ||
      preserved.workspace.snapshot.calendar.status !== 'available'
    )
      throw Error('Public update lost local data');
    mode = 'success';
    await page.locator('dialog').waitFor({ state: 'hidden' });
    await page.waitForTimeout(300);
    await page.screenshot({ path: `output/playwright/public-sync-${width}.png` });
    if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth))
      throw Error('Viewport overflow');
  }
  return {
    publicOnly: true,
    duplicateBlocked: true,
    failureAndOfflinePreserveData: true,
    viewports: [1366, 399],
  };
}
