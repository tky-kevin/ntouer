// Run against a fresh browser session and npm run preview on port 4173.
// playwright-cli run-code --filename scripts/verify-session-browser.js
async function verify(page) {
  let signed = false,
    mode = 'success',
    expired = false;
  const calls = [];
  const dismissMissingGrades = async () => {
    await page.getByRole('dialog', { name: '無法完成操作' }).waitFor();
    await page
      .getByText('本次未取得成績，尚無已保存的成績可顯示，請稍後再更新。', { exact: true })
      .waitFor();
    await page.getByRole('button', { name: '知道了', exact: true }).click();
  };
  const respond = (route, data, status = 200) =>
    route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(data) });
  await page.route('**/api/v1/**', async (route) => {
    const url = route.request().url(),
      path = url.split('/api/v1/')[1];
    calls.push(path);
    if (path === 'auth/session')
      return respond(route, {
        data: { authenticated: signed, profileId: signed ? 'qa-session' : undefined },
      });
    if (path === 'auth/login') {
      await page.waitForTimeout(150);
      if (mode === 'loginLimit')
        return respond(
          route,
          {
            error: {
              code: 'RATE_LIMITED',
              diagnosticCode: 'LOGIN_ACCOUNT_RATE_LIMIT',
              message: '等待一分鐘',
            },
            requestId: 'login-limit',
          },
          429,
        );
      signed = true;
      return respond(route, { data: { authenticated: true, profileId: 'qa-session' } });
    }
    if (path.startsWith('sync?')) {
      if (mode === 'expire' && !expired) {
        expired = true;
        signed = false;
        return respond(
          route,
          { error: { code: 'UNAUTHORIZED', message: '登入過期' }, requestId: 'expired' },
          401,
        );
      }
      if (mode === 'syncLimit')
        return respond(
          route,
          {
            error: {
              code: 'RATE_LIMITED',
              diagnosticCode: 'SYNC_ALREADY_RUNNING',
              message: '正在同步',
            },
            requestId: 'sync-limit',
          },
          429,
        );
      if (mode === 'multiError')
        return respond(
          route,
          {
            error: {
              code: 'UPSTREAM_UNAVAILABLE',
              diagnosticCode: path.includes('courses') ? 'FORM_CHANGED' : 'GRADES_CHANGED',
              message: '無法取得資料，請稍後再試。',
            },
            requestId: path.includes('courses') ? 'course-error' : 'grade-error',
          },
          503,
        );
      return respond(route, {
        data: path.includes('courses')
          ? {
              section: 'courses',
              profileId: 'qa-session',
              term: { id: '115-1', start: null, end: null },
              courses: [],
              enrolledCourses: [],
              timetable: { status: 'available', ignoredCells: 0, reconciledCells: 0 },
            }
          : {
              section: 'grades',
              profileId: 'qa-session',
              gradeTerms: {},
              gradesStatus: 'no_records_returned',
            },
      });
    }
    return respond(route, {
      data: {
        section: 'calendar',
        term: { id: '115-1', start: '2026-09-01', end: '2027-01-31' },
        calendarEvents: [],
        calendar: { status: 'available', excludedDates: [] },
      },
    });
  });
  await page.goto('http://127.0.0.1:4173');
  await page.waitForTimeout(350);
  if (calls.some((x) => x !== 'auth/session')) throw Error('Automatic startup request ' + calls);
  await page.evaluate(async () => {
    const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, [
        'encrypt',
        'decrypt',
      ]),
      iv = crypto.getRandomValues(new Uint8Array(12));
    const encrypted = await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv },
      key,
      new TextEncoder().encode(JSON.stringify({ username: 'synthetic', password: 'synthetic' })),
    );
    const db = await new Promise((resolve) => {
      const r = indexedDB.open('ntouer-local');
      r.onsuccess = () => resolve(r.result);
    });
    await new Promise((resolve) => {
      const tx = db.transaction('records', 'readwrite');
      tx.objectStore('records').put({ mode: 'local', key, iv, encrypted }, 'credentials');
      tx.oncomplete = resolve;
    });
    db.close();
  });
  calls.length = 0;
  await page.reload();
  await page.waitForTimeout(350);
  if (calls.some((x) => x !== 'auth/session')) throw Error('Reload synced');
  await page.evaluate(() =>
    localStorage.setItem(
      'ntouer.preferences.v1',
      JSON.stringify({
        ...JSON.parse(localStorage.getItem('ntouer.preferences.v1') || '{}'),
        theme: 'amber',
      }),
    ),
  );
  calls.length = 0;
  await page.getByRole('button', { name: '更新資料', exact: true }).evaluate((el) => {
    el.click();
    el.click();
  });
  await page.waitForTimeout(50);
  if (await page.getByRole('dialog', { name: '登入教務帳號' }).count())
    throw Error('Saved synchronization opened login form');
  await page.waitForTimeout(800);
  await page.locator('.sync-percent').waitFor({ state: 'hidden' });
  await dismissMissingGrades();
  await page.locator('dialog').waitFor({ state: 'hidden' });
  if (
    calls.filter((x) => x === 'auth/login').length !== 1 ||
    !calls.includes('sync?section=courses')
  )
    throw Error('Saved login failed ' + calls);
  if ((await page.evaluate(() => document.documentElement.dataset.theme)) !== 'amber')
    throw Error('Owner change lost preferences');
  const savedLogin = [...calls];
  calls.length = 0;
  await page.reload();
  await page.waitForTimeout(350);
  if (calls.some((x) => x !== 'auth/session')) throw Error('Authenticated reload synced ' + calls);
  mode = 'expire';
  calls.length = 0;
  await page.getByRole('button', { name: '更新資料', exact: true }).click();
  await page.waitForTimeout(800);
  await page.locator('.sync-percent').waitFor({ state: 'hidden' });
  await dismissMissingGrades();
  await page.locator('dialog').waitFor({ state: 'hidden' });
  if (
    calls.filter((x) => x === 'auth/login').length !== 1 ||
    calls.filter((x) => x === 'sync?section=courses').length !== 2
  )
    throw Error('Expiry recovery failed ' + calls);
  const recovery = [...calls];
  mode = 'syncLimit';
  calls.length = 0;
  await page.getByRole('button', { name: '更新資料', exact: true }).click();
  await page.getByRole('dialog', { name: '無法完成操作' }).waitFor();
  if (calls.length !== 1) throw Error('Rate limit cascaded ' + calls);
  await page.getByRole('button', { name: '知道了' }).click();
  await page.locator('dialog').waitFor({ state: 'hidden' });
  await page.waitForTimeout(250);
  if (await page.locator('dialog').count()) throw Error('Duplicate rate dialog');
  mode = 'multiError';
  calls.length = 0;
  await page.getByRole('button', { name: '更新資料', exact: true }).click();
  await page.getByRole('dialog', { name: '無法完成操作' }).waitFor();
  await page.getByText('錯誤資訊', { exact: true }).click();
  await page.getByText('查詢編號：course-error').waitFor();
  await page.getByText('查詢編號：grade-error').waitFor();
  await page.getByRole('button', { name: '知道了' }).click();
  await page.locator('dialog').waitFor({ state: 'hidden' });
  signed = false;
  mode = 'loginLimit';
  calls.length = 0;
  await page.reload();
  await page.waitForTimeout(350);
  calls.length = 0;
  await page.getByRole('button', { name: '更新資料', exact: true }).evaluate((el) => {
    el.click();
    el.click();
  });
  await page.getByRole('dialog', { name: '無法完成操作' }).waitFor();
  if (
    calls.filter((x) => x === 'auth/login').length !== 1 ||
    calls.some((x) => x.startsWith('sync?'))
  )
    throw Error('Login limit retried ' + calls);
  await page.getByRole('button', { name: '知道了' }).click();
  await page.getByRole('dialog', { name: '無法完成操作' }).waitFor({ state: 'hidden' });
  if (await page.getByRole('dialog', { name: '登入教務帳號' }).count())
    throw Error('Saved login failure opened form');
  // Manual form submissions are also single-flight before authentication.
  await page.evaluate(async () => {
    const db = await new Promise((resolve) => {
      const r = indexedDB.open('ntouer-local');
      r.onsuccess = () => resolve(r.result);
    });
    await new Promise((resolve) => {
      const tx = db.transaction('records', 'readwrite');
      tx.objectStore('records').delete('credentials');
      tx.oncomplete = resolve;
    });
    db.close();
  });
  await page.reload();
  await page.waitForTimeout(350);
  calls.length = 0;
  await page.getByRole('button', { name: '開啟設定', exact: true }).click();
  await page.getByRole('button', { name: '登入教務帳號', exact: true }).click();
  await page.getByLabel('學號', { exact: true }).fill('synthetic');
  await page.getByLabel('密碼', { exact: true }).fill('synthetic');
  await page.locator('dialog form').evaluate((el) => {
    el.requestSubmit();
    el.requestSubmit();
  });
  await page.getByRole('dialog', { name: '無法完成操作' }).waitFor();
  if (calls.filter((x) => x === 'auth/login').length !== 1)
    throw Error('Manual login duplicated ' + calls);
  await page.getByRole('button', { name: '知道了' }).click();
  await page.getByRole('dialog', { name: '無法完成操作' }).waitFor({ state: 'hidden' });
  await page
    .getByRole('dialog', { name: '登入教務帳號' })
    .getByRole('button', { name: '關閉' })
    .click();
  await page.locator('dialog').waitFor({ state: 'hidden' });
  // Cancelled device verification must not send any login request or fall back to local decryption.
  await page.evaluate(async () => {
    const db = await new Promise((resolve) => {
      const r = indexedDB.open('ntouer-local');
      r.onsuccess = () => resolve(r.result);
    });
    await new Promise((resolve) => {
      const tx = db.transaction('records', 'readwrite');
      tx.objectStore('records').put(
        {
          mode: 'device',
          id: new Uint8Array([1]).buffer,
          salt: new Uint8Array(32),
          iv: new Uint8Array(12),
          encrypted: new ArrayBuffer(0),
        },
        'credentials',
      );
      tx.oncomplete = resolve;
    });
    db.close();
  });
  await page.addInitScript(() => {
    Object.defineProperty(navigator.credentials, 'get', {
      value: async () => {
        throw new DOMException('cancel', 'NotAllowedError');
      },
      configurable: true,
    });
  });
  await page.reload();
  await page.waitForTimeout(350);
  calls.length = 0;
  await page.getByRole('button', { name: '更新資料', exact: true }).click();
  await page.getByRole('dialog', { name: '無法完成操作' }).waitFor();
  if (calls.includes('auth/login')) throw Error('Cancelled device attempted login');
  return {
    noReloadSync: true,
    savedLogin,
    recovery,
    rateLimitStops: true,
    oneErrorDialogPerSync: true,
    deviceCancellationStops: true,
  };
}
