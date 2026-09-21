// Synthetic transport only; the real upstream is never contacted.
async function verify(page) {
  for (const [width, height] of [
    [1366, 900],
    [399, 799],
  ]) {
    const context = await page.context().browser().newContext({
      viewport: { width, height },
      serviceWorkers: 'block',
    });
    const tab = await context.newPage();
    let release;
    const gate = new Promise((resolve) => {
      release = resolve;
    });
    await context.route('**/api/v1/**', async (route) => {
      if (route.request().url().endsWith('/auth/session')) {
        return route.fulfill({
          contentType: 'application/json',
          body: JSON.stringify({
            data: { authenticated: true, profileId: 'synthetic-loading' },
          }),
        });
      }
      await gate;
      return route.fulfill({
        status: 503,
        contentType: 'application/json',
        body: JSON.stringify({
          error: { code: 'UPSTREAM_UNAVAILABLE', message: '無法取得資料，請稍後再試。' },
          requestId: 'synthetic-loading',
        }),
      });
    });
    try {
      await tab.goto('http://127.0.0.1:4173');
      await tab.getByRole('button', { name: '開啟設定', exact: true }).click();
      await tab.getByRole('button', { name: '登出', exact: true }).waitFor();
      await tab.keyboard.press('Escape');
      await tab.locator('dialog').waitFor({ state: 'hidden' });
      await tab.getByRole('navigation').getByRole('button', { name: '課表', exact: true }).click();
      await tab.getByRole('button', { name: '更新資料', exact: true }).click();
      await tab.getByRole('progressbar', { name: '載入目前頁面資料', exact: true }).waitFor();
      if (!(await tab.getByRole('button', { name: '更新資料', exact: true }).isDisabled()))
        throw Error('Duplicate refresh allowed');
      await tab.screenshot({ path: `output/playwright/app-loading-${width}.png` });
      release();
      await tab.getByRole('dialog', { name: '無法完成操作', exact: true }).waitFor();
      await tab.getByRole('button', { name: '知道了', exact: true }).click();
      await tab.locator('dialog').waitFor({ state: 'hidden' });
      await tab
        .getByRole('progressbar', { name: '載入目前頁面資料', exact: true })
        .waitFor({ state: 'hidden' });
      if (!(await tab.getByRole('button', { name: '更新資料', exact: true }).isEnabled()))
        throw Error('Refresh remained busy');
      await tab.getByRole('navigation').getByRole('button', { name: '成績', exact: true }).click();
      await tab.getByText('尚未取得成績', { exact: true }).waitFor();
      if (await tab.evaluate(() => document.documentElement.scrollWidth > innerWidth))
        throw Error('Layout overflow');
    } finally {
      release();
      await context.close();
    }
  }
  return {
    desktopAndMobile: true,
    loading: true,
    failure: true,
    emptyGrades: true,
    duplicateRefreshBlocked: true,
  };
}
