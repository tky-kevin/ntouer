// Synthetic only: reminders never cause login or background synchronization.
async function verify(page) {
  const snapshot = {
    source: 'ntou',
    profileId: 'semester-test',
    referenceDate: '2026-09-01',
    term: { id: '115-1', start: null, end: null },
    courses: [],
    calendarEvents: [],
    gradeTerms: {},
  };
  const calls = [];
  let failing = true;
  let releaseCourses;
  await page.route('**/api/v1/**', async (route) => {
    const path = route.request().url().split('/api/v1/')[1];
    calls.push(path);
    const reply = (data) =>
      route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({ data, requestId: 'semester-test' }),
      });
    if (path === 'auth/session') return reply({ authenticated: true, profileId: 'semester-test' });
    if (failing)
      return route.fulfill({
        status: 503,
        contentType: 'application/json',
        body: JSON.stringify({
          error: { code: 'UPSTREAM_UNAVAILABLE', message: '測試更新失敗' },
          requestId: 'semester-test',
        }),
      });
    const term = { id: '115-2', start: null, end: null };
    if (path === 'sync?section=courses') {
      await new Promise((resolve) => {
        releaseCourses = resolve;
      });
      return reply({ section: 'courses', profileId: 'semester-test', term, courses: [] });
    }
    if (path === 'sync?section=grades')
      return reply({
        section: 'grades',
        profileId: 'semester-test',
        gradeTerms: {},
        gradesStatus: 'no_records_returned',
      });
    if (path.startsWith('calendar?'))
      return reply({
        section: 'calendar',
        term,
        calendarEvents: [],
        calendar: { status: 'unavailable', excludedDates: [] },
      });
    if (path.startsWith('timetable?'))
      return reply({
        profileId: 'semester-test',
        term: { ...term, id: new URL(route.request().url()).searchParams.get('term') },
        courses: [],
        calendarEvents: [],
      });
    throw Error('Unexpected request ' + path);
  });
  await page.clock.setFixedTime(new Date('2027-02-01T00:01:00+08:00'));
  await page.goto('http://127.0.0.1:4173');
  await page.getByRole('heading', { name: '首頁', exact: true }).waitFor();
  for (const width of [1366, 399]) {
    await page.setViewportSize({ width, height: width === 399 ? 799 : 900 });
    await page.evaluate(async (snapshot) => {
      const db = await new Promise((resolve) => {
        const r = indexedDB.open('ntouer-local');
        r.onsuccess = () => resolve(r.result);
      });
      await new Promise((resolve) => {
        const tx = db.transaction('records', 'readwrite');
        tx.objectStore('records').put(
          { version: 1, owner: 'semester-test', snapshot, edits: {}, courses: [], events: [] },
          'workspace:semester-test',
        );
        tx.objectStore('records').put('semester-test', 'active-owner');
        tx.oncomplete = resolve;
      });
      db.close();
      sessionStorage.clear();
    }, snapshot);
    failing = true;
    calls.length = 0;
    await page.reload();
    const notice = page.getByRole('complementary', { name: '學期更新提醒' });
    await notice.waitFor();
    if (!(await notice.innerText()).includes('115-2')) throw Error('Missing new semester hint');
    await page
      .getByRole('navigation', { name: '主要分頁' })
      .getByRole('button', { name: '課表', exact: true })
      .click();
    await notice.waitFor();
    if (calls.some((path) => path !== 'auth/session'))
      throw Error('Reminder triggered automatic sync');
    await page.context().setOffline(true);
    await notice.waitFor();
    await page.screenshot({
      path: `output/playwright/semester-notice-${width}.png`,
      fullPage: true,
    });
    await page.context().setOffline(false);
    await notice.getByRole('button').click();
    await page.getByRole('button', { name: '知道了', exact: true }).waitFor();
    await page.getByRole('button', { name: '知道了', exact: true }).click();
    await notice.waitFor();
    await page.waitForFunction(() => !document.querySelector('.semester-notice button')?.disabled);
    failing = false;
    releaseCourses = undefined;
    await notice.getByRole('button').click();
    await page.getByRole('button', { name: '更新中…', exact: true }).waitFor();
    if (!(await notice.getByRole('button').isDisabled()))
      throw Error('Repeated update not disabled');
    for (let i = 0; !releaseCourses && i < 50; i++)
      await new Promise((resolve) => setTimeout(resolve, 20));
    if (!releaseCourses) throw Error('Courses request missing');
    releaseCourses();
    await notice.waitFor({ state: 'hidden' });
    await page.waitForFunction(
      () => document.querySelector('.nav-settings')?.getAttribute('aria-busy') === 'false',
    );
    await page.reload();
    await page.getByRole('heading', { name: '課表', exact: true }).waitFor();
    if (await notice.count()) throw Error('Updated semester reminder survived reload');
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
    if (overflow) throw Error('Mobile layout overflow');
  }
  return {
    passed: true,
    viewports: [1366, 399],
    checks: [
      'no automatic sync',
      'offline notice',
      'failure retained',
      'busy disabled',
      'successful update and reload',
    ],
  };
}
