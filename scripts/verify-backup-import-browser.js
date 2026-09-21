// Fresh browser session, local preview, synthetic backup and transport only.
async function verify(page) {
  await page.route('**/api/v1/**', (route) =>
    route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({ data: { authenticated: false } }),
    }),
  );
  const backup = {
    format: 'ntouer-backup',
    version: 1,
    workspace: {
      version: 1,
      owner: 'local',
      courses: [],
      events: [
        {
          id: 'imported-event',
          title: '匯入測試活動',
          date: '2026-09-25',
          start: '',
          end: '',
          room: '',
          description: '',
          category: '個人',
        },
      ],
      edits: {},
    },
    preferences: { theme: 'coral', countdowns: [], primary: '', shortcuts: ['calendar'] },
  };
  const failures = [];
  page.on('pageerror', (error) => failures.push(error.message));
  for (const [width, height] of [
    [1366, 900],
    [399, 799],
  ]) {
    await page.setViewportSize({ width, height });
    backup.preferences.theme = width === 1366 ? 'coral' : 'paper';
    await page.goto('http://127.0.0.1:4173');
    await page.getByRole('button', { name: '開啟設定', exact: true }).click();
    await page.getByRole('button', { name: '本機資料與匯入／匯出', exact: true }).click();
    await page.getByLabel('匯入 JSON', { exact: true }).evaluate((input, data) => {
      const transfer = new DataTransfer();
      transfer.items.add(
        new File([JSON.stringify(data)], 'synthetic-backup.json', { type: 'application/json' }),
      );
      input.files = transfer.files;
      input.dispatchEvent(new Event('change', { bubbles: true }));
    }, backup);
    await page.getByText('匯入預覽', { exact: true }).waitFor();
    const original = await page.evaluate(() => localStorage.getItem('ntouer.preferences.v1'));
    await page.evaluate(() => {
      window.qaGetItem = Storage.prototype.getItem;
      Storage.prototype.getItem = function (key) {
        if (key === 'ntouer.preferences.v1')
          throw new DOMException('Synthetic read failure', 'SecurityError');
        return window.qaGetItem.call(this, key);
      };
    });
    await page.getByRole('button', { name: '確認取代並重新載入', exact: true }).click();
    const errorDialog = page.getByRole('dialog', { name: '無法完成操作', exact: true });
    await errorDialog.waitFor({ timeout: 3000 });
    await page.getByRole('button', { name: '知道了', exact: true }).click();
    await errorDialog.waitFor({ state: 'hidden' });
    if (!(await page.getByRole('button', { name: '確認取代並重新載入', exact: true }).isEnabled()))
      throw Error('Read failure left import busy');
    await page.getByText('匯入預覽', { exact: true }).waitFor();
    await page.evaluate(() => {
      Storage.prototype.getItem = window.qaGetItem;
      delete window.qaGetItem;
    });
    if ((await page.evaluate(() => localStorage.getItem('ntouer.preferences.v1'))) !== original)
      throw Error('Failed read modified preferences');
    await page.screenshot({ path: `output/playwright/backup-retry-${width}.png` });
    const expectRecoverableError = async () => {
      await page.getByRole('button', { name: '確認取代並重新載入', exact: true }).click();
      await errorDialog.waitFor();
      await page.getByRole('button', { name: '知道了', exact: true }).click();
      await errorDialog.waitFor({ state: 'hidden' });
      if (
        !(await page.getByRole('button', { name: '確認取代並重新載入', exact: true }).isEnabled())
      )
        throw Error('Import remained busy');
      await page.getByText('匯入預覽', { exact: true }).waitFor();
      await page
        .getByRole('progressbar', { name: '處理本機資料', exact: true })
        .waitFor({ state: 'hidden' });
    };
    await page.evaluate(() => {
      window.qaSetItem = Storage.prototype.setItem;
      Storage.prototype.setItem = function (key, value) {
        if (key === 'ntouer.preferences.v1')
          throw new DOMException('Synthetic full storage', 'QuotaExceededError');
        return window.qaSetItem.call(this, key, value);
      };
    });
    await expectRecoverableError();
    await page.evaluate(() => {
      Storage.prototype.setItem = window.qaSetItem;
      delete window.qaSetItem;
    });
    if ((await page.evaluate(() => localStorage.getItem('ntouer.preferences.v1'))) !== original)
      throw Error('Failed write changed preference');
    await page.evaluate(() => {
      window.qaPut = IDBObjectStore.prototype.put;
      IDBObjectStore.prototype.put = function (value, key) {
        if (this.name === 'records' && key === 'workspace:local')
          throw new DOMException('Synthetic full database', 'QuotaExceededError');
        return window.qaPut.call(this, value, key);
      };
    });
    await expectRecoverableError();
    if ((await page.evaluate(() => localStorage.getItem('ntouer.preferences.v1'))) !== original)
      throw Error('Workspace failure did not restore preference');
    await page.evaluate((previous) => {
      window.qaSetItem = Storage.prototype.setItem;
      Storage.prototype.setItem = function (key, value) {
        if (key === 'ntouer.preferences.v1' && value === previous)
          throw new DOMException('Synthetic rollback failure', 'SecurityError');
        return window.qaSetItem.call(this, key, value);
      };
    }, original);
    await page.getByRole('button', { name: '確認取代並重新載入', exact: true }).click();
    await page
      .getByText(
        '匯入未完成，工作區未更新，但設定未能復原。請重新整理後檢查外觀設定，再重試匯入。',
        { exact: true },
      )
      .waitFor();
    await page.getByRole('button', { name: '知道了', exact: true }).click();
    await errorDialog.waitFor({ state: 'hidden' });
    await page.evaluate((previous) => {
      IDBObjectStore.prototype.put = window.qaPut;
      Storage.prototype.setItem = window.qaSetItem;
      delete window.qaPut;
      delete window.qaSetItem;
      localStorage.setItem('ntouer.preferences.v1', previous);
    }, original);
    // Keep an IDB transaction active to observe busy UI and duplicate clicks deterministically.
    await page.evaluate(async () => {
      const db = await new Promise((resolve, reject) => {
        const request = indexedDB.open('ntouer-local');
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      const tx = db.transaction(['records', 'concurrency'], 'readwrite');
      window.qaReleaseImport = false;
      function hold() {
        const request = tx.objectStore('records').get('active-owner');
        request.onsuccess = () => {
          if (!window.qaReleaseImport) hold();
        };
      }
      tx.oncomplete = () => db.close();
      hold();
    });
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready;
    });
    await page.context().setOffline(true);
    try {
      await page
        .getByRole('button', { name: '確認取代並重新載入', exact: true })
        .evaluate((button) => {
          button.click();
          button.click();
        });
      await page.getByRole('progressbar', { name: '處理本機資料', exact: true }).waitFor();
      if (await errorDialog.count()) throw Error('Duplicate click started a second import');
      if (!(await page.getByRole('button', { name: '取消匯入', exact: true }).isDisabled()))
        throw Error('Pending import could be cancelled');
      await page.screenshot({ path: `output/playwright/backup-busy-${width}.png` });
      await Promise.all([
        page.waitForEvent('load'),
        page.evaluate(() => {
          window.qaReleaseImport = true;
        }),
      ]);
      await page.getByRole('button', { name: '開啟設定', exact: true }).waitFor();
      await page.waitForFunction(
        (theme) => document.documentElement.dataset.theme === theme,
        backup.preferences.theme,
      );
      const restored = await page.evaluate(async () => {
        const db = await new Promise((resolve) => {
          const request = indexedDB.open('ntouer-local');
          request.onsuccess = () => resolve(request.result);
        });
        const result = await new Promise((resolve) => {
          const request = db.transaction('records').objectStore('records').get('workspace:local');
          request.onsuccess = () => resolve(request.result);
        });
        db.close();
        return result;
      });
      if (restored.events.length !== 1 || restored.events[0].id !== 'imported-event')
        throw Error('Backup workspace was not imported exactly once');
      if (
        JSON.parse(await page.evaluate(() => localStorage.getItem('ntouer.preferences.v1')))
          .countdowns.length !== 0
      )
        throw Error('Imported empty preference changed');
      await page.screenshot({ path: `output/playwright/backup-success-${width}.png` });
    } finally {
      await page.context().setOffline(false);
    }
  }
  if (failures.length) throw Error('Uncaught browser errors: ' + failures.join('; '));
  return {
    readFailureRecoverable: true,
    writeFailureRecoverable: true,
    workspaceRollback: true,
    rollbackFailureVisible: true,
    previewRetained: true,
    busyAndDuplicateGuard: true,
    offlineRetrySucceeds: true,
    desktopAndMobile: true,
  };
}
