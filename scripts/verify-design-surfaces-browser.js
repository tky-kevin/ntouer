// Synthetic UI only: verify the shared shell and dialog interactions at both viewport sizes.
async function verify(page) {
  await page.route('**/api/v1/**', (route) =>
    route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({ data: { authenticated: false } }),
    }),
  );
  await page.goto('http://127.0.0.1:4173');
  await page.getByRole('button', { name: '開啟設定', exact: true }).click();
  await ui.openPalette(page);
  await page.getByRole('button', { name: '查看設計系統' }).click();
  await page.locator('dialog').waitFor({ state: 'hidden' });
  await page.evaluate(() => document.fonts.ready);
  const contrast = (a, b) => {
    const luminance = (color) => {
      const channels = color
        .match(/[\d.]+/g)
        .slice(0, 3)
        .map(Number);
      return channels.reduce((sum, value, i) => {
        const c = value / 255;
        return (
          sum +
          (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4) * [0.2126, 0.7152, 0.0722][i]
        );
      }, 0);
    };
    const x = luminance(a),
      y = luminance(b);
    return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
  };
  for (const [width, height] of [
    [320, 640],
    [399, 799],
    [1366, 900],
  ]) {
    await page.setViewportSize({ width, height });
    for (const theme of ['海港冰藍', '日光奶黃']) {
      await page.getByRole('button', { name: theme, exact: true }).click();
      // Theme effects and the existing control color transitions must settle before capture.
      await page.waitForTimeout(200);
      await page.evaluate(() => scrollTo(0, 0));
      await page.screenshot({ path: `output/playwright/design-system-${width}-${theme}.png` });
      const trigger = page.getByRole('button', { name: '預覽彈出視窗', exact: true });
      await trigger.focus();
      await page.keyboard.press('Enter');
      const dialog = page.getByRole('dialog', { name: '彈出視窗示例' });
      await dialog.waitFor();
      await page.waitForFunction(() =>
        document
          .querySelector('dialog')
          ?.getAnimations()
          .every((a) => a.playState === 'finished'),
      );
      const colors = await dialog.locator('.modal-heading').evaluate((el) => {
        const s = getComputedStyle(el);
        return [s.color, s.backgroundColor];
      });
      if (contrast(...colors) < 4.5) throw Error('Unreadable dialog heading');
      const box = await dialog.boundingBox();
      if (
        box.x < 0 ||
        box.x + box.width + 8 > width ||
        box.y < 0 ||
        box.y + box.height + 8 > height
      )
        throw Error('Dialog or hard shadow escapes viewport');
      await dialog.getByText('主題色標題帶、清楚的硬邊框，以及向右下偏移的純色陰影。').click();
      if (!(await dialog.isVisible())) throw Error('Content click dismissed the dialog');
      for (let i = 0; i < 5; i++) await page.keyboard.press('Tab');
      if (!(await dialog.evaluate((el) => el.contains(document.activeElement))))
        throw Error('Keyboard focus escaped modal');
      await page.screenshot({ path: `output/playwright/design-dialog-${width}-${theme}.png` });
      await page.keyboard.press('Escape');
      await dialog.waitFor({ state: 'hidden' });
      if (!(await trigger.evaluate((el) => el === document.activeElement)))
        throw Error('Focus did not return to opener');
    }
    await page.getByRole('button', { name: '開啟設定', exact: true }).click();
    await ui.openPalette(page);
    const settings = page.getByRole('dialog', { name: '設定', exact: true });
    await settings
      .getByRole('button', { name: '刪除本機資料', exact: true })
      .scrollIntoViewIfNeeded();
    const close = await settings.getByRole('button', { name: '關閉', exact: true }).boundingBox();
    if (close.y < 0 || close.y + close.height > height)
      throw Error('Long form hides the close action');
    await page.screenshot({ path: `output/playwright/design-settings-${width}.png` });
    await page.keyboard.press('Escape');
    await settings.waitFor({ state: 'hidden' });
    if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth))
      throw Error('Horizontal page overflow');
  }
  const measured = page.getByRole('progressbar', { name: '同步進度示例', exact: true });
  if ((await measured.getAttribute('value')) !== '60')
    throw Error('Determinate progress lost its value');
  if (
    (await page.getByRole('progressbar', { name: '等候回應示例' }).getAttribute('value')) !== null
  )
    throw Error('Unknown progress invents a percentage');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.getByRole('button', { name: '預覽彈出視窗', exact: true }).click();
  if (
    await page
      .locator('dialog')
      .evaluate((el) => el.getAnimations().some((a) => a.playState === 'running'))
  )
    throw Error('Reduced-motion dialog still animates');
  await page.keyboard.press('Escape');
  await page.locator('dialog').waitFor({ state: 'hidden' });
  for (const label of ['首頁', '成績', '課表', '行事曆']) {
    await page
      .getByRole('navigation', { name: '主要分頁' })
      .getByRole('button', { name: label, exact: true })
      .click();
    if ((await page.locator('main h1').textContent()) !== label)
      throw Error('Page has no accessible title');
    if (await page.locator('.app-header h1').count()) throw Error('Redundant header title remains');
    const title = await page.locator('main h1').boundingBox();
    if (title.height > 1) throw Error('Page title still takes visual space');
    if (
      (await page
        .getByRole('navigation', { name: '主要分頁' })
        .getByRole('button', { name: label, exact: true })
        .getAttribute('aria-current')) !== 'page'
    )
      throw Error('Navigation lost current-page semantics');
  }
  return {
    viewportSizes: 3,
    themes: 2,
    focusRestored: true,
    longFormCloseVisible: true,
    reducedMotion: true,
    progressSemantics: true,
  };
}
