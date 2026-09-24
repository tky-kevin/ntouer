// Empty guest pages share one sign-in prompt; saved local courses remain available offline.
async function verify(page) {
  await page.route('**/api/v1/**', (route) =>
    route.fulfill({ json: { data: { authenticated: false } } }),
  );
  await page.goto('http://127.0.0.1:4173');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const [width, height] of [
    [320, 640],
    [1366, 900],
  ]) {
    await page.setViewportSize({ width, height });
    let previousBounds;
    for (const view of ['成績', '課表']) {
      await page
        .getByRole('navigation', { name: '主要分頁' })
        .getByRole('button', { name: view, exact: true })
        .click();
      const prompt = page.locator('.auth-required');
      await prompt.waitFor();
      await page.evaluate(() => document.fonts.ready);
      if (await page.locator('main h2, main h3, main .timetable, main .timetable-controls').count())
        throw Error('Guest prompt retains a redundant heading or empty timetable');
      if (await prompt.locator('.panel, .auth-preview').count())
        throw Error('Guest prompt is still boxed or decorated with a fake preview');
      const bounds = await prompt.boundingBox();
      if (previousBounds && JSON.stringify(bounds) !== JSON.stringify(previousBounds))
        throw Error('Grades and timetable sign-in prompts use different layouts');
      previousBounds = bounds;
      await page.screenshot({ path: `output/playwright/guest-${view}-${width}.png` });
      await prompt.getByRole('button', { name: '登入教務帳號', exact: true }).click();
      const login = page.getByRole('dialog', { name: '登入教務帳號', exact: true });
      await login.waitFor();
      await login.getByRole('button', { name: '關閉', exact: true }).click();
      await login.waitFor({ state: 'hidden' });
    }
  }
  await page.evaluate(async () => {
    const db = await new Promise((resolve) => {
      const request = indexedDB.open('ntouer-local');
      request.onsuccess = () => resolve(request.result);
    });
    await new Promise((resolve, reject) => {
      const tx = db.transaction('records', 'readwrite');
      tx.objectStore('records').put(
        {
          version: 1,
          owner: 'local',
          edits: {},
          events: [],
          courses: [
            {
              id: '115-1:guest-course',
              code: 'guest-course',
              title: '自訂讀書課',
              teacher: '',
              credits: 0,
              day: 1,
              start: '09:10',
              end: '10:00',
              room: '',
            },
          ],
        },
        'workspace:local',
      );
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  });
  await page.reload();
  await page.locator('.timetable').waitFor();
  await page.context().setOffline(true);
  if (await page.locator('.auth-required').count())
    throw Error('Saved local courses are hidden behind sign-in');
  await page.getByLabel('課表學期').selectOption('115-1');
  await page.getByText('自訂讀書課', { exact: true }).first().waitFor();
  await page.context().setOffline(false);
  return { matchingGuestPages: true, loginOpens: true, localCoursesAvailableOffline: true };
}
