// Synthetic local data and authentication only. No academic network requests.
async function verify(page) {
  let signed = false;
  const calls = [];
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.route('**/api/v1/**', (route) => {
    const path = new URL(route.request().url()).pathname;
    calls.push(path);
    if (path.endsWith('/auth/login')) signed = true;
    const data = path.endsWith('/auth/login')
      ? { authenticated: true, profileId: 'account-a' }
      : { authenticated: signed, profileId: signed ? 'account-b' : undefined };
    return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ data }) });
  });
  const event = (i, description = '') => ({
    id: `synthetic-${i}`,
    title: '舊活動',
    date: '2000-01-01',
    start: '',
    end: '',
    room: '',
    description,
    category: '個人',
  });
  const workspace = (events) => ({ version: 1, owner: 'local', edits: {}, courses: [], events });
  async function seed(w) {
    signed = false;
    await page.goto('http://127.0.0.1:4173');
    await page.getByRole('navigation').waitFor();
    await page.evaluate(async (value) => {
      const db = await new Promise((resolve) => {
        const r = indexedDB.open('ntouer-local');
        r.onsuccess = () => resolve(r.result);
      });
      await new Promise((resolve) => {
        const tx = db.transaction('records', 'readwrite'),
          records = tx.objectStore('records');
        records.clear();
        records.put(value, 'workspace:local');
        records.put('local', 'active-owner');
        tx.oncomplete = resolve;
      });
      db.close();
      sessionStorage.clear();
    }, w);
    await page.reload();
    await page.getByRole('navigation').waitFor();
  }
  async function records() {
    return page.evaluate(async () => {
      const db = await new Promise((resolve) => {
        const r = indexedDB.open('ntouer-local');
        r.onsuccess = () => resolve(r.result);
      });
      const result = await new Promise((resolve) => {
        const tx = db.transaction('records'),
          store = tx.objectStore('records');
        const w = store.get('workspace:local'),
          owner = store.get('active-owner'),
          b = store.get('workspace:account-b');
        tx.oncomplete = () =>
          resolve({
            count: w.result.events.length,
            description: w.result.events[0]?.description,
            owner: owner.result,
            otherAccount: b.result,
          });
      });
      db.close();
      return result;
    });
  }
  for (const [width, height] of [
    [1366, 900],
    [399, 799],
  ]) {
    await page.setViewportSize({ width, height });
    await seed(workspace(Array.from({ length: 2000 }, (_, i) => event(i))));
    await page.getByRole('navigation').getByRole('button', { name: '行事曆', exact: true }).click();
    await page.getByRole('button', { name: '新增活動', exact: true }).click();
    await page.getByLabel('活動名稱').fill('不能丟失的草稿');
    await page.getByRole('button', { name: '加入行事曆', exact: true }).click();
    const errorDialog = page.getByRole('dialog', { name: '無法完成操作', exact: true });
    await errorDialog.getByText(/個人活動超過上限/).waitFor();
    if ((await records()).count !== 2000) throw Error('Oversized write was committed');
    await page.screenshot({
      path: `output/playwright/quality-capacity-${width}.png`,
      animations: 'disabled',
    });
    await errorDialog.getByRole('button', { name: '知道了', exact: true }).click();
    await errorDialog.waitFor({ state: 'hidden' });
    if ((await page.getByLabel('活動名稱').inputValue()) !== '不能丟失的草稿')
      throw Error('Rejected write discarded draft');
    await page.reload();
    await page.getByRole('navigation').waitFor();

    // The same large file the old picker rejected must preview, commit and reload.
    const big = workspace(Array.from({ length: 1200 }, (_, i) => event(i, '學'.repeat(2000))));
    await page.getByRole('button', { name: '開啟設定', exact: true }).click();
    await page.getByRole('button', { name: '本機資料與匯入／匯出', exact: true }).click();
    await page.getByLabel('匯入 JSON', { exact: true }).evaluate((input, w) => {
      const file = new File(
        [JSON.stringify({ format: 'ntouer-backup', version: 1, workspace: w, preferences: null })],
        'large-synthetic.json',
        { type: 'application/json' },
      );
      if (file.size <= 5 * 1024 * 1024) throw Error('Fixture is too small');
      const transfer = new DataTransfer();
      transfer.items.add(file);
      input.files = transfer.files;
      input.dispatchEvent(new Event('change', { bubbles: true }));
    }, big);
    await page.getByText('匯入預覽', { exact: true }).waitFor();
    await page.getByRole('button', { name: '確認取代並重新載入', exact: true }).click();
    await page.getByRole('navigation').waitFor();
    await page.getByRole('dialog').waitFor({ state: 'hidden' });
    const restored = await records();
    if (restored.count !== 1200 || restored.description !== '學'.repeat(2000))
      throw Error('Large backup did not roundtrip');

    // Login A's response and the shared browser session for B must not mix workspaces.
    await seed(workspace([event('private-guest')]));
    calls.length = 0;
    await page.getByRole('button', { name: '開啟設定', exact: true }).click();
    await page.getByRole('button', { name: '登入教務帳號', exact: true }).click();
    await page.getByLabel('學號', { exact: true }).fill('synthetica');
    await page.getByLabel('密碼', { exact: true }).fill('synthetic-only');
    await page.getByRole('button', { name: '登入', exact: true }).click();
    await errorDialog.getByText(/登入帳號已變更/).waitFor();
    const unchanged = await records();
    if (unchanged.owner !== 'local' || unchanged.count !== 1 || unchanged.otherAccount)
      throw Error('Session race adopted the wrong account');
    if (calls.some((p) => /\/(sync|timetable|calendar)$/.test(p)))
      throw Error('Session race started synchronization');
    await page.screenshot({
      path: `output/playwright/quality-login-identity-${width}.png`,
      animations: 'disabled',
    });
  }
  if (errors.length) throw Error(errors.join('\n'));
  return {
    desktopAndMobile: true,
    capacityRejectedBeforeCommit: true,
    draftPreserved: true,
    largeBackupRoundTrip: true,
    loginIdentityMismatchRejected: true,
  };
}
