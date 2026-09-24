// Fresh browser session; local preview and synthetic API/storage faults only.
async function verify(page) {
  let signed = false;
  let offline = false;
  let holdLogin = false;
  let loginHeld;
  let releaseLogin;
  const calls = [];
  const term = { id: '115-1', start: null, end: null };
  await page.route('**/api/v1/**', async (route) => {
    const path = route.request().url().split('/api/v1/')[1];
    calls.push(path);
    if (offline) return route.abort('internetdisconnected');
    let data;
    if (path === 'auth/login') {
      if (holdLogin)
        await new Promise((resolve) => {
          releaseLogin = resolve;
          loginHeld();
        });
      signed = true;
      data = { authenticated: true, profileId: 'qa-login' };
    } else if (path === 'auth/session')
      data = { authenticated: signed, profileId: signed ? 'qa-login' : undefined };
    else if (path.startsWith('sync?section=courses'))
      data = { section: 'courses', profileId: 'qa-login', term, courses: [], enrolledCourses: [] };
    else if (path.startsWith('sync?section=grades'))
      data = {
        section: 'grades',
        profileId: 'qa-login',
        gradeTerms: {},
        gradesStatus: 'available',
      };
    else data = { section: 'calendar', term, calendarEvents: [] };
    return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ data }) });
  });
  const read = () =>
    page.evaluate(async () => {
      const db = await new Promise((resolve) => {
        const r = indexedDB.open('ntouer-local');
        r.onsuccess = () => resolve(r.result);
      });
      const values = await Promise.all(
        ['active-owner', 'workspace:local', 'workspace:qa-login'].map(
          (key) =>
            new Promise((resolve) => {
              const r = db.transaction('records').objectStore('records').get(key);
              r.onsuccess = () => resolve(r.result);
            }),
        ),
      );
      db.close();
      return values;
    });
  const results = [];
  for (const [width, height] of [
    [1366, 900],
    [399, 799],
  ]) {
    await page.setViewportSize({ width, height });
    signed = false;
    offline = false;
    await page.goto('http://127.0.0.1:4173');
    await page.getByRole('button', { name: '開啟設定', exact: true }).waitFor();
    await page.evaluate(async () => {
      const event = (id, title) => ({
        id,
        title,
        date: '2026-09-22',
        start: '',
        end: '',
        room: '',
        description: '',
        category: '個人',
      });
      const base = { version: 1, edits: {}, courses: [] };
      const db = await new Promise((resolve) => {
        const r = indexedDB.open('ntouer-local');
        r.onsuccess = () => resolve(r.result);
      });
      await new Promise((resolve) => {
        const tx = db.transaction(['records', 'concurrency'], 'readwrite');
        tx.objectStore('records').clear();
        tx.objectStore('concurrency').clear();
        tx.objectStore('concurrency').put(crypto.randomUUID(), 'epoch');
        const records = tx.objectStore('records');
        records.put('local', 'active-owner');
        records.put(
          {
            ...base,
            owner: 'local',
            events: [event('guest', '訪客活動'), event('shared', '訪客重複')],
          },
          'workspace:local',
        );
        records.put(
          { ...base, owner: 'qa-login', events: [event('shared', '帳號活動')] },
          'workspace:qa-login',
        );
        tx.oncomplete = resolve;
      });
      db.close();
    });
    await page.reload();
    await page.getByRole('button', { name: '開啟設定', exact: true }).click();
    await page.getByRole('button', { name: '登入教務帳號', exact: true }).click();
    await page.getByLabel('學號', { exact: true }).fill('synthetic');
    await page.getByLabel('密碼', { exact: true }).fill('synthetic');
    await page.evaluate(() => {
      window.qaPut = IDBObjectStore.prototype.put;
      IDBObjectStore.prototype.put = function (value, key) {
        if (key === 'workspace:qa-login')
          throw new DOMException('Synthetic full storage', 'QuotaExceededError');
        return window.qaPut.call(this, value, key);
      };
    });
    calls.length = 0;
    holdLogin = true;
    const heldLogin = new Promise((resolve) => {
      loginHeld = resolve;
    });
    await page.locator('dialog form').evaluate((form) => {
      form.requestSubmit();
      form.requestSubmit();
    });
    await heldLogin;
    try {
      await page.getByRole('progressbar', { name: '驗證登入', exact: true }).waitFor();
      if (!(await page.getByRole('button', { name: '登入', exact: true }).isDisabled()))
        throw Error('Pending login allowed duplicate submission');
      if ((await read())[0] !== 'local') throw Error('Pending login changed active owner');
      await page.screenshot({ path: `output/playwright/login-workspace-loading-${width}.png` });
    } finally {
      holdLogin = false;
      releaseLogin();
    }
    const error = page.getByRole('dialog', { name: '無法完成操作', exact: true });
    await error.waitFor();
    if (
      calls.filter((path) => path === 'auth/login').length !== 1 ||
      calls.some((path) => path.startsWith('sync?'))
    )
      throw Error('Failed activation started duplicate login or sync');
    const failed = await read();
    if (failed[0] !== 'local' || failed[1].events.length !== 2 || failed[2].events.length !== 1)
      throw Error('Failed activation changed active owner or workspace');
    await page.getByRole('button', { name: '知道了', exact: true }).click();
    await error.waitFor({ state: 'hidden' });
    await page.screenshot({ path: `output/playwright/login-workspace-failure-${width}.png` });
    await page.evaluate(() => {
      IDBObjectStore.prototype.put = window.qaPut;
      delete window.qaPut;
    });
    // Offline login preserves the same form and local data, and never starts sync.
    offline = true;
    calls.length = 0;
    await page.getByRole('button', { name: '登入', exact: true }).click();
    await error.waitFor();
    if (calls.some((path) => path.startsWith('sync?')) || (await read())[0] !== 'local')
      throw Error('Offline login changed owner');
    await page.getByRole('button', { name: '知道了', exact: true }).click();
    await error.waitFor({ state: 'hidden' });
    offline = false;
    calls.length = 0;
    await page.getByRole('button', { name: '登入', exact: true }).click();
    await page
      .getByRole('dialog', { name: '登入教務帳號', exact: true })
      .waitFor({ state: 'hidden' });
    await page.locator('.sync-percent').waitFor({ state: 'hidden' });
    const success = await read();
    if (
      success[0] !== 'qa-login' ||
      success[2].events.map((event) => event.title).join(',') !== '帳號活動,訪客活動'
    )
      throw Error('Retry lost guest data or account precedence');
    if (
      !calls.includes('sync?section=courses') ||
      calls.filter((path) => path === 'auth/login').length !== 1
    )
      throw Error('Successful login did not continue one synchronization');
    await page.reload();
    await page.getByRole('button', { name: '開啟設定', exact: true }).waitFor();
    if ((await read())[2].events.length !== 2)
      throw Error('Merged workspace did not survive reload');
    await page.screenshot({ path: `output/playwright/login-workspace-success-${width}.png` });
    results.push({
      width,
      failedActivationPreservesGuest: true,
      offlineRetry: true,
      accountWins: true,
      syncOnce: true,
    });
  }
  return results;
}
