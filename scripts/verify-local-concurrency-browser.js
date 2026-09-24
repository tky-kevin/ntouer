// Run in a fresh Playwright session against the preview at port 4173.
async function verify(page) {
  const context = page.context();
  const calls = [];
  await context.route('**/api/v1/**', (route) => {
    calls.push(route.request().url());
    return route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({ data: { authenticated: false } }),
    });
  });
  await page.route('**/storage-fixture', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<title>Storage migration fixture</title>' }),
  );
  await page.goto('http://127.0.0.1:4173/storage-fixture');
  await page.evaluate(async () => {
    const course = {
      id: 'C:A-3-13:10',
      code: 'C',
      title: '範例課程',
      teacher: '教師',
      room: 'R101',
      credits: 3,
      day: 3,
      start: '13:10',
      end: '15:00',
    };
    const workspace = {
      version: 1,
      owner: 'local',
      edits: {},
      courses: [],
      events: [],
      snapshot: {
        source: 'ntou',
        referenceDate: '2026-09-16',
        term: { id: '115-1', start: null, end: null },
        courses: [course],
        calendarEvents: [],
        gradeTerms: {},
      },
    };
    const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, [
      'encrypt',
      'decrypt',
    ]);
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const encrypted = await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv },
      key,
      new TextEncoder().encode(JSON.stringify({ username: 'synthetic', password: 'synthetic' })),
    );
    const db = await new Promise((resolve, reject) => {
      const r = indexedDB.open('ntouer-local', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('records');
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    });
    await new Promise((resolve, reject) => {
      const tx = db.transaction('records', 'readwrite');
      tx.objectStore('records').put(workspace, 'workspace:local');
      tx.objectStore('records').put('local', 'active-owner');
      tx.objectStore('records').put({ mode: 'local', key, iv, encrypted }, 'credentials');
      tx.oncomplete = resolve;
      tx.onabort = () => reject(tx.error);
    });
    db.close();
  });
  await page.setViewportSize({ width: 1366, height: 900 });
  await page.goto('http://127.0.0.1:4173');
  const read = (target) =>
    target.evaluate(async () => {
      const db = await new Promise((resolve, reject) => {
        const r = indexedDB.open('ntouer-local');
        r.onsuccess = () => resolve(r.result);
        r.onerror = () => reject(r.error);
      });
      const result = await new Promise((resolve, reject) => {
        const tx = db.transaction('records');
        const w = tx.objectStore('records').get('workspace:local');
        const credentials = tx.objectStore('records').get('credentials');
        const count = tx.objectStore('records').count();
        tx.oncomplete = () =>
          resolve({
            version: db.version,
            workspace: w.result,
            count: count.result,
            keyPreserved:
              credentials.result?.key instanceof CryptoKey && !credentials.result.key.extractable,
          });
        tx.onabort = () => reject(tx.error);
      });
      db.close();
      return result;
    });
  const openEditor = async (target) => {
    await target.getByRole('navigation').getByRole('button', { name: '課表', exact: true }).click();
    await target.locator('.course-block').click();
  };
  await openEditor(page);
  const migrated = await read(page);
  if (migrated.version !== 2 || !migrated.keyPreserved || migrated.count !== 3)
    throw Error('Migration lost records or key');
  const other = await context.newPage();
  try {
    await other.setViewportSize({ width: 399, height: 799 });
    await other.goto('http://127.0.0.1:4173');
    await openEditor(other);
    await page.getByLabel('課程備註').fill('第一分頁保存');
    await other.getByLabel('課程備註').fill('第二分頁未保存');
    await page.getByRole('button', { name: '儲存課程', exact: true }).click();
    await page.locator('dialog').waitFor({ state: 'hidden' });
    await other.getByRole('button', { name: '儲存課程', exact: true }).click();
    await other
      .getByText('本機資料已由其他分頁更新，未覆寫資料。請先保留尚未保存的內容，再重新整理。')
      .waitFor();
    await other.screenshot({ path: 'output/playwright/local-conflict-mobile.png' });
    await other.getByRole('button', { name: '知道了' }).click();
    if ((await other.getByLabel('課程備註').inputValue()) !== '第二分頁未保存')
      throw Error('Unsaved form was discarded');
    if (!JSON.stringify((await read(page)).workspace.edits).includes('第一分頁保存'))
      throw Error('Winner was overwritten');
    await page.screenshot({ path: 'output/playwright/local-saved-desktop.png' });
    await page.getByRole('button', { name: '開啟設定' }).click();
    await page.getByRole('button', { name: '刪除本機資料', exact: true }).click();
    await Promise.all([
      page.waitForEvent('load'),
      page.getByRole('button', { name: '確認刪除本機資料', exact: true }).click(),
    ]);
    await other.getByRole('button', { name: '儲存課程', exact: true }).click();
    await other
      .getByText('本機資料已在其他分頁刪除，這個分頁不會再保存資料。請重新整理。')
      .waitFor();
    if ((await read(page)).count !== 0) throw Error('Deleted records resurrected');
    await page.getByRole('navigation').getByRole('button', { name: '課表', exact: true }).click();
    await ui.openSettings(page);
    await page.getByRole('button', { name: '新增自訂課程', exact: true }).click();
    await page.getByLabel('課程名稱').fill('清空後新增');
    await page.getByLabel('開始時間').fill('16:00');
    await page.getByLabel('結束時間').fill('17:00');
    await context.setOffline(true);
    try {
      await page.getByRole('dialog').getByRole('button', { name: '新增課程', exact: true }).click();
      await page.locator('dialog').waitFor({ state: 'hidden' });
      const fresh = await read(page);
      if (fresh.workspace.courses.length !== 1 || fresh.workspace.courses[0].title !== '清空後新增')
        throw Error('Fresh page cannot save offline');
    } finally {
      await context.setOffline(false);
    }
    if (calls.some((url) => !/auth\/(session|logout)$/.test(url)))
      throw Error('Unexpected school request');
    return {
      v1Migration: true,
      encryptedKeyPreserved: true,
      conflictRejected: true,
      unsavedFormPreserved: true,
      deletionFenced: true,
      freshOfflineSave: true,
    };
  } finally {
    await other.close();
  }
}
