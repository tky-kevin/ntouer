// Synthetic data only. Run against a fresh preview browser session.
async function verify(page) {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  let requests = 0;
  await page.route('**/api/v1/**', async (route) => {
    const path = route.request().url().split('/api/v1/')[1];
    if (path === 'auth/session')
      return route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({ data: { authenticated: true, profileId: 'qa-audit' } }),
      });
    if (path.startsWith('timetable?')) {
      requests++;
      await page.waitForTimeout(250);
      throw Error('Unexpected school request');
    }
    throw Error('Unexpected API ' + path);
  });
  await page.goto('http://127.0.0.1:4173');
  await page.evaluate(async () => {
    const enrolled = [
      { id: 'C:A', code: 'C', title: '範例連堂課程', teacher: '範例教師', credits: 3 },
      { id: 'D:A', code: 'D', title: '範例通識課程', teacher: '範例教師', credits: 2 },
    ];
    const courses = ['13:10', '14:10', '15:10'].map((start, i) => ({
      ...enrolled[0],
      id: 'C:A-2-' + start,
      day: 2,
      start,
      end: ['14:00', '15:00', '16:00'][i],
      room: i === 1 ? 'ROOM-B' : 'ROOM-A',
    }));
    const snapshot = {
      source: 'ntou',
      referenceDate: '2026-09-16',
      term: { id: '115-1', start: null, end: null },
      courses,
      enrolledCourses: enrolled,
      gradeTerms: { '114-1': [] },
      calendarEvents: [],
      timetable: { status: 'available', ignoredCells: 0, reconciledCells: 0 },
    };
    const table = { ...snapshot, term: { id: '114-1', start: null, end: null } };
    const workspace = {
      version: 1,
      owner: 'qa-audit',
      snapshot,
      edits: {},
      courses: [],
      events: [],
      timetables: { '114-1': table },
    };
    const db = await new Promise((resolve) => {
      const r = indexedDB.open('ntouer-local', 1);
      r.onsuccess = () => resolve(r.result);
    });
    await new Promise((resolve) => {
      const tx = db.transaction('records', 'readwrite');
      tx.objectStore('records').put(workspace, 'workspace:qa-audit');
      tx.objectStore('records').put('qa-audit', 'active-owner');
      tx.oncomplete = resolve;
    });
    db.close();
    sessionStorage.clear();
    return table;
  });
  await page.reload();
  await page.getByRole('navigation').getByRole('button', { name: '課表', exact: true }).click();
  await page.getByLabel('課表學期').selectOption('114-1');
  if (requests) throw Error('Cached selection fetched automatically');

  for (const [width, height] of [
    [320, 740],
    [399, 799],
    [1366, 900],
  ]) {
    await page.setViewportSize({ width, height });
    await page.getByLabel('課表學期').selectOption('115-1');
    const select = page.getByLabel('課表學期'),
      add = page.getByRole('button', { name: '新增課程', exact: true }),
      previous = page.getByRole('button', { name: '上一週' });
    const a = await add.boundingBox(),
      b = await select.boundingBox(),
      c = await previous.boundingBox();
    if (!(c.x < a.x && a.x + a.width <= b.x && Math.abs(a.y - b.y) < 1 && a.height === b.height))
      throw Error('Toolbar order/alignment');
    if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth))
      throw Error('Overflow');
    await page.getByRole('button', { name: '下一週' }).click();
    await page.getByRole('button', { name: '上一週' }).click();
    await page.screenshot({ path: `output/timetable-toolbar-${width}.png` });
    await select.selectOption('114-1');
    if (await previous.count()) throw Error('Historical navigation');
    const old = await select.boundingBox();
    if (Math.abs(old.x - b.x) > 1) throw Error('Semester shifted');
  }
  return {
    order: true,
    aligned: true,
    currentAndHistorical: true,
    widths: [320, 399, 1366],
    requests,
  };
}
