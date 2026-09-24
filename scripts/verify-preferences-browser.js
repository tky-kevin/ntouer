// Synthetic workspace only; verifies local editing without academic network calls.
async function verify(page) {
  await page.route('**/qa-preferences', (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: '<!doctype html><title>Preference fixture</title>',
    }),
  );
  const calls = [];
  await page.route('**/api/v1/**', (r) => {
    calls.push(r.request().url());
    return r.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({ data: { authenticated: false } }),
    });
  });
  await page.goto('http://127.0.0.1:4173');
  await page.evaluate(async () => {
    const c = {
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
    const event = (id, title, date) => ({
      id,
      title,
      date,
      start: '',
      end: '',
      room: '',
      description: '校方公告',
      category: '校務',
    });
    const snapshot = {
      source: 'ntou',
      referenceDate: '2026-09-16',
      term: { id: '115-1', start: null, end: null },
      courses: [c],
      enrolledCourses: [{ ...c, id: 'C:A' }],
      gradeTerms: {},
      calendarEvents: [
        event('holiday', '中秋節放假', '2026-09-25'),
        event('register', '註冊截止', '2026-09-28'),
      ],
      calendar: { status: 'available', excludedDates: ['2026-09-25'] },
      timetable: { status: 'available', ignoredCells: 0, reconciledCells: 0 },
    };
    const w = { version: 1, owner: 'local', snapshot, edits: {}, courses: [], events: [] };
    const db = await new Promise((resolve) => {
      const r = indexedDB.open('ntouer-local');
      r.onsuccess = () => resolve(r.result);
    });
    await new Promise((resolve) => {
      const tx = db.transaction('records', 'readwrite');
      tx.objectStore('records').put(w, 'workspace:local');
      tx.objectStore('records').put('local', 'active-owner');
      tx.oncomplete = resolve;
    });
    db.close();
    sessionStorage.clear();
    localStorage.removeItem('ntouer.preferences.v1');
  });
  await page.reload();
  const closeDialog = async () => {
    await page.keyboard.press('Escape');
    await page.locator('dialog').waitFor({ state: 'hidden' });
  };
  for (const [width, height] of [
    [1366, 900],
    [399, 799],
  ]) {
    await page.setViewportSize({ width, height });
    // Seed published preferences without a mounted app racing to save its own state.
    await page.goto('http://127.0.0.1:4173/qa-preferences');
    await page.evaluate(() => {
      localStorage.setItem(
        'ntouer.preferences.v1',
        JSON.stringify({
          theme: 'custom',
          custom: { canvas: '#ffffff', accent: '#e5c52a' },
          countdowns: ['holiday', 'register'],
          primary: 'register',
          shortcuts: ['grades', 'timetable', 'calendar'],
        }),
      );
      sessionStorage.clear();
    });
    await page.goto('http://127.0.0.1:4173');
    await page.getByText('距離註冊截止', { exact: true }).waitFor();
    await page.waitForFunction(() => document.documentElement.dataset.theme === 'custom');
    await page.screenshot({ path: `output/playwright/preferences-home-${width}.png` });
    await page.getByRole('button', { name: '新增常用功能', exact: true }).click();
    const shortcutDialog = page.getByRole('dialog', { name: '自訂常用功能', exact: true });
    await shortcutDialog.getByLabel('外觀設定', { exact: true }).check();
    if (!(await shortcutDialog.getByLabel('設計系統', { exact: true }).isDisabled()))
      throw Error('Shortcut limit lost');
    await closeDialog();
    await page.getByRole('button', { name: '新增常用功能', exact: true }).click();
    if (await shortcutDialog.getByLabel('外觀設定', { exact: true }).isChecked())
      throw Error('Cancelled shortcut draft leaked');
    await shortcutDialog.getByRole('button', { name: '上移行事曆', exact: true }).click();
    await shortcutDialog.getByRole('button', { name: '儲存變更', exact: true }).click();
    await shortcutDialog.waitFor({ state: 'hidden' });
    const order = await page
      .locator('.shortcut-grid .shortcut:not(.shortcut-add)')
      .allTextContents();
    if (order.join(',') !== '成績,行事曆,課表') throw Error('Shortcut reorder lost');
    await page.getByRole('button', { name: '管理', exact: true }).click();
    const countdownDialog = page.getByRole('dialog', { name: '管理倒數', exact: true });
    await countdownDialog.getByRole('checkbox').first().uncheck();
    await closeDialog();
    await page.getByRole('button', { name: '管理', exact: true }).click();
    if (!(await countdownDialog.getByRole('checkbox').first().isChecked()))
      throw Error('Cancelled countdown draft leaked');
    await countdownDialog
      .getByRole('button', { name: '設為主要倒數：中秋節放假', exact: true })
      .click();
    await countdownDialog.getByRole('button', { name: '儲存倒數', exact: true }).click();
    await countdownDialog.waitFor({ state: 'hidden' });
    await page.getByText('距離中秋節放假', { exact: true }).waitFor();
    await page.getByRole('button', { name: '開啟設定', exact: true }).click();
    await ui.openPalette(page);
    await page.evaluate(() => {
      window.qaSetItem = Storage.prototype.setItem;
      Storage.prototype.setItem = function (key, value) {
        if (key === 'ntouer.preferences.v1')
          throw new DOMException('Synthetic quota', 'QuotaExceededError');
        return window.qaSetItem.call(this, key, value);
      };
    });
    await page.getByRole('button', { name: '海港冰藍', exact: true }).click();
    await page.getByText('瀏覽器無法保存設定，本次操作仍可使用。', { exact: true }).waitFor();
    if ((await page.evaluate(() => document.documentElement.dataset.theme)) !== 'harbor')
      throw Error('Failed save blocked in-memory theme');
    await page.screenshot({ path: `output/playwright/preferences-failure-${width}.png` });
    await page.getByRole('button', { name: '知道了', exact: true }).click();
    await page
      .getByRole('dialog', { name: '無法完成操作', exact: true })
      .waitFor({ state: 'hidden' });
    await page.evaluate(() => {
      Storage.prototype.setItem = window.qaSetItem;
      delete window.qaSetItem;
    });
    await page.getByRole('button', { name: '日光奶黃', exact: true }).click();
    await page
      .getByText('瀏覽器無法保存設定，本次操作仍可使用。', { exact: true })
      .waitFor({ state: 'hidden' });
    await page.getByRole('button', { name: '刪除本機資料', exact: true }).click();
    await page.getByRole('dialog', { name: '刪除本機資料？', exact: true }).waitFor();
    await page.keyboard.press('Escape');
    await page
      .getByRole('dialog', { name: '刪除本機資料？', exact: true })
      .waitFor({ state: 'hidden' });
    await page.getByRole('dialog', { name: '設定', exact: true }).waitFor();
    await page.evaluate(() => {
      window.qaClear = IDBObjectStore.prototype.clear;
      IDBObjectStore.prototype.clear = function () {
        throw new DOMException('Synthetic failure', 'UnknownError');
      };
    });
    await page.getByRole('button', { name: '刪除本機資料', exact: true }).click();
    await page.getByRole('button', { name: '確認刪除本機資料', exact: true }).click();
    await page.getByRole('dialog', { name: '無法完成操作', exact: true }).waitFor();
    await page.getByRole('button', { name: '知道了', exact: true }).click();
    await page
      .getByRole('dialog', { name: '無法完成操作', exact: true })
      .waitFor({ state: 'hidden' });
    if (!(await page.getByRole('button', { name: '確認刪除本機資料', exact: true }).isEnabled()))
      throw Error('Delete failure left confirmation busy');
    await page.evaluate(() => {
      IDBObjectStore.prototype.clear = window.qaClear;
      delete window.qaClear;
    });
    await page.keyboard.press('Escape');
    await page
      .getByRole('dialog', { name: '刪除本機資料？', exact: true })
      .waitFor({ state: 'hidden' });
    await closeDialog();
    await page.getByRole('button', { name: '管理', exact: true }).click();
    for (const checkbox of await countdownDialog.getByRole('checkbox').all())
      await checkbox.uncheck();
    await countdownDialog.getByRole('button', { name: '儲存倒數', exact: true }).click();
    await countdownDialog.waitFor({ state: 'hidden' });
    await page.getByText('尚未選擇未來倒數', { exact: true }).waitFor();
    await page.reload();
    await page.getByRole('button', { name: '開啟設定', exact: true }).waitFor();
    if (!(await page.getByText('尚未選擇未來倒數', { exact: true }).count()))
      throw Error('Explicit empty countdown selection was overwritten on reload');
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready;
    });
    await page.context().setOffline(true);
    try {
      await page.reload();
      await page.getByText('尚未選擇未來倒數', { exact: true }).waitFor();
      await page.waitForFunction(() => document.documentElement.dataset.theme === 'daylight');
      await page.getByRole('button', { name: '管理', exact: true }).click();
      await countdownDialog.getByRole('checkbox').first().check();
      await countdownDialog.getByRole('button', { name: '儲存倒數', exact: true }).click();
      await countdownDialog.waitFor({ state: 'hidden' });
      await page.reload();
      await page.getByText('距離中秋節放假', { exact: true }).waitFor();
    } finally {
      await page.context().setOffline(false);
    }
    if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth))
      throw Error('Layout overflow');
  }
  if (calls.some((url) => /sync|snapshot|timetable|grades/.test(url)))
    throw Error('Preferences invoked academic data');
  return {
    legacyV1: true,
    draftCancel: true,
    reorder: true,
    storageFailure: true,
    deleteCancel: true,
    deleteFailure: true,
    emptySelectionPersists: true,
    offline: true,
    desktopAndMobile: true,
  };
}
