// Synthetic workspace only; verifies local editing without academic network calls.
async function verify(page) {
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
  await page.setViewportSize({ width: 399, height: 799 });
  const nav = (n) =>
    page.getByRole('navigation').getByRole('button', { name: n, exact: true }).click();
  await page.getByText('09.25', { exact: true }).waitFor();
  await page.getByText('09.28', { exact: true }).waitFor();
  await nav('課表');
  await page.locator('.course-block').click();
  await page.getByLabel('課程備註').fill('記得帶筆電');
  await page.getByLabel('課程顏色').fill('#aa6699');
  await page.getByRole('button', { name: '儲存課程', exact: true }).click();
  await page.locator('dialog').waitFor({ state: 'hidden' });
  await page.locator('.course-block').click();
  if ((await page.getByLabel('課程備註').inputValue()) !== '記得帶筆電') throw Error('Note lost');
  await page
    .locator('dialog[data-exiting=false]')
    .evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished.catch(() => {}))));
  await page.screenshot({ path: 'output/course-editor-mobile.png' });
  await page.getByRole('button', { name: '關閉', exact: true }).click();
  await page.locator('dialog').waitFor({ state: 'hidden' });
  await page.getByRole('button', { name: '新增課程', exact: true }).click();
  await page.getByLabel('課程名稱').fill('自訂研習');
  await page.locator('select[name=day]').selectOption('3');
  await page.getByLabel('開始時間').fill('16:00');
  await page.getByLabel('結束時間').fill('17:00');
  await page.getByRole('dialog').getByRole('button', { name: '新增課程', exact: true }).click();
  await page.locator('dialog').waitFor({ state: 'hidden' });
  await page.getByRole('button', { name: /星期三 自訂研習/ }).waitFor();
  await nav('行事曆');
  await page.getByRole('button', { name: '日曆分類', exact: true }).click();
  await page.getByRole('checkbox', { name: '假期與停課' }).waitFor();
  await page.getByRole('checkbox', { name: '選課與註冊' }).waitFor();
  await page.getByRole('button', { name: '管理分類', exact: true }).click();
  await page.getByRole('dialog').getByLabel('分類名稱', { exact: true }).nth(6).fill('私人');
  await page.getByLabel('私人顏色').fill('#338877');
  await page.getByRole('button', { name: '新增分類', exact: true }).click();
  await page.getByRole('dialog').getByLabel('分類名稱', { exact: true }).last().fill('社團');
  await page.getByRole('button', { name: '儲存分類', exact: true }).click();
  await page.locator('dialog').waitFor({ state: 'hidden' });
  await page.getByRole('button', { name: '新增活動', exact: true }).click();
  await page.getByLabel('活動名稱').fill('社團討論');
  await page.getByText('分類、地點與備註', { exact: true }).click();
  await page
    .getByRole('dialog')
    .getByLabel('日曆分類', { exact: true })
    .selectOption({ label: '社團' });
  await page.getByRole('button', { name: '加入行事曆', exact: true }).click();
  await page.locator('dialog').waitFor({ state: 'hidden' });
  await page.locator('.calendar-bar').filter({ hasText: '社團討論' }).click();
  await page.getByRole('button', { name: '編輯活動', exact: true }).click();
  await page.getByText('分類、地點與備註', { exact: true }).click();
  await page.getByLabel('活動名稱').fill('社團討論更新');
  await page.getByLabel('開始時間').fill('18:00');
  await page.getByLabel('結束時間').fill('17:00');
  await page.getByRole('button', { name: '儲存活動', exact: true }).click();
  if ((await page.getByLabel('結束時間', { exact: true }).getAttribute('aria-invalid')) !== 'true')
    throw Error('Invalid range is not attached to its field');
  await page.getByLabel('結束時間').fill('19:00');
  await page
    .getByRole('dialog')
    .getByLabel('日曆分類', { exact: true })
    .selectOption({ label: '活動' });
  await page.getByLabel('活動備註').fill('帶筆記本');
  await page
    .locator('dialog[data-exiting=false]')
    .evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished.catch(() => {}))));
  await page.screenshot({ path: 'output/event-editor-mobile.png' });
  await page.getByRole('button', { name: '儲存活動', exact: true }).click();
  await page.locator('dialog').waitFor({ state: 'hidden' });
  for (const [width, height] of [
    [399, 799],
    [1366, 900],
  ]) {
    await page.setViewportSize({ width, height });
    await page.evaluate(() => scrollTo(0, 0));
    const b = page.getByRole('button', { name: '2026-09-16，查看當日行程', exact: true });
    const ok = await b.evaluate((el) => {
      const p = el.getBoundingClientRect(),
        s = el.querySelector('span').getBoundingClientRect();
      return (
        Math.abs(p.x + p.width / 2 - s.x - s.width / 2) < 2 &&
        getComputedStyle(el).backgroundColor !== 'rgba(0, 0, 0, 0)'
      );
    });
    if (!ok) throw Error('Date style wrong');
    await page.getByRole('navigation').getByRole('button', { name: '成績', exact: true }).hover();
    const shape = await page.getByRole('navigation').evaluate((el) => {
      const selected = getComputedStyle(el, '::before'),
        hover = getComputedStyle(el.querySelectorAll('button')[1], '::before');
      return (
        selected.clipPath === hover.clipPath &&
        selected.clipPath.startsWith('polygon') &&
        getComputedStyle(el.querySelectorAll('button')[1]).backgroundColor === 'rgba(0, 0, 0, 0)'
      );
    });
    if (!shape) throw Error('Hover shape diverged');
    await page.screenshot({ path: `output/calendar-edit-${width}.png` });
  }
  await page.reload();
  await page.locator('.calendar-bar').filter({ hasText: '社團討論更新' }).click();
  await page.getByRole('button', { name: '編輯活動', exact: true }).click();
  await page.getByText('分類、地點與備註', { exact: true }).click();
  if ((await page.getByLabel('活動備註').inputValue()) !== '帶筆記本')
    throw Error('Event edit lost on reload');
  await page.getByRole('button', { name: '更多操作', exact: true }).click();
  await page.keyboard.press('Escape');
  if (!(await page.getByRole('dialog', { name: '編輯活動', exact: true }).isVisible()))
    throw Error('Menu Escape dismissed the editor');
  await page.getByRole('button', { name: '更多操作', exact: true }).click();
  await page.getByRole('menuitem', { name: '刪除活動', exact: true }).click();
  await page.locator('dialog').waitFor({ state: 'hidden' });
  if (await page.locator('.calendar-bar').filter({ hasText: '社團討論更新' }).count())
    throw Error('Event not deleted');
  await page.getByRole('button', { name: '復原', exact: true }).click();
  await page.locator('.calendar-bar').filter({ hasText: '社團討論更新' }).waitFor();
  await page.reload();
  await page.locator('.calendar-bar').filter({ hasText: '社團討論更新' }).waitFor();
  await page.locator('.calendar-bar').filter({ hasText: '中秋節放假' }).click();
  if (await page.getByRole('button', { name: '編輯活動', exact: true }).count())
    throw Error('School event exposed editable content');
  await page
    .getByRole('dialog')
    .getByLabel('日曆分類', { exact: true })
    .selectOption({ label: '社團' });
  await page.getByRole('button', { name: '儲存活動分類', exact: true }).click();
  await page.locator('dialog').waitFor({ state: 'hidden' });
  await page.getByRole('button', { name: '管理分類', exact: true }).click();
  await page.getByRole('button', { name: '刪除分類 社團', exact: true }).click();
  await page.getByRole('button', { name: '儲存分類', exact: true }).click();
  await page.locator('dialog').waitFor({ state: 'hidden' });
  await page.locator('.calendar-bar').filter({ hasText: '中秋節放假' }).click();
  if (
    (await page.getByRole('dialog').getByLabel('日曆分類', { exact: true }).inputValue()) !==
    'personal'
  )
    throw Error('Deleted category not reassigned');
  await page.getByRole('button', { name: '關閉', exact: true }).click();
  await page.locator('dialog').waitFor({ state: 'hidden' });
  await nav('課表');
  await page.getByRole('button', { name: /星期三 範例課程/ }).click();
  await page.getByRole('button', { name: '刪除課程', exact: true }).click();
  await page.locator('dialog').waitFor({ state: 'hidden' });
  if (await page.getByRole('button', { name: /星期三 範例課程/ }).count())
    throw Error('Course not deleted');
  await page.getByRole('button', { name: '新增課程', exact: true }).click();
  await page.getByText('還原已刪除的校方課程', { exact: true }).click();
  await page.getByRole('button', { name: '還原 範例課程', exact: true }).click();
  await page.getByRole('button', { name: '關閉', exact: true }).click();
  await page.locator('dialog').waitFor({ state: 'hidden' });
  await page.getByRole('button', { name: /星期三 範例課程/ }).waitFor();
  await page.context().setOffline(true);
  await nav('行事曆');
  await page.getByRole('checkbox', { name: '私人', exact: true }).waitFor();
  await page.context().setOffline(false);
  await page.getByRole('button', { name: '新增活動', exact: true }).click();
  await page.getByLabel('活動名稱').fill('保存失敗測試');
  await page.evaluate(() => {
    globalThis.__qaPut = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function () {
      throw new DOMException('Synthetic quota', 'QuotaExceededError');
    };
  });
  await page.getByRole('button', { name: '加入行事曆', exact: true }).click();
  await page
    .getByText('本機儲存空間不足，資料未保存。請釋放空間後重試。', { exact: true })
    .waitFor();
  await page.evaluate(() => {
    IDBObjectStore.prototype.put = globalThis.__qaPut;
    delete globalThis.__qaPut;
  });
  await page.getByRole('button', { name: '知道了', exact: true }).click();
  await page.getByRole('dialog', { name: '無法完成操作' }).waitFor({ state: 'hidden' });
  if ((await page.getByLabel('活動名稱').inputValue()) !== '保存失敗測試')
    throw Error('Failed save discarded draft');
  await page
    .getByRole('dialog', { name: '新增活動' })
    .getByRole('button', { name: '關閉', exact: true })
    .click();
  if (calls.some((url) => !url.endsWith('/auth/session')))
    throw Error('Local edit contacted academic service');
  return {
    courseNoteColor: true,
    addCourse: true,
    eventCRUD: true,
    categories: true,
    schoolClassification: true,
    datesCentered: true,
    parallelogramHover: true,
    countdownFormat: true,
    noSchoolRequests: true,
  };
}
