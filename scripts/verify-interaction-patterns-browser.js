// No credentials or school traffic: test the compact shell and reusable interactions.
async function verify(page) {
  await page.route('**/api/v1/**', (route) =>
    route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({ data: { authenticated: false } }),
    }),
  );
  await page.goto('http://127.0.0.1:4173');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const [width, height] of [
    [320, 640],
    [399, 799],
    [1366, 900],
  ]) {
    await page.setViewportSize({ width, height });
    if (await page.locator('header').count())
      throw Error('An extra header still consumes content height');
    const main = await page.locator('main').boundingBox();
    if (main.y > 20) throw Error('Content does not start at the top');
    const buttons = await page
      .getByRole('navigation', { name: '主要分頁' })
      .getByRole('button')
      .all();
    if (buttons.length !== 5) throw Error('Navigation contains duplicate global actions');
    for (const button of buttons) {
      const box = await button.boundingBox();
      if (box.width < 44 || box.height < 44)
        throw Error('Compact navigation shrunk a touch target');
    }
    await page.getByRole('button', { name: '開啟設定', exact: true }).click();
    const palette = page
      .getByRole('dialog', { name: '設定', exact: true })
      .locator('details')
      .filter({ hasText: '外觀配色' });
    if (await palette.evaluate((el) => el.open))
      throw Error('Secondary palette choices open by default');
    await page.screenshot({ path: `output/playwright/compact-settings-${width}.png` });
    await page.getByRole('button', { name: '查看設計系統', exact: true }).click();
    await page.locator('dialog').waitFor({ state: 'hidden' });
    await page
      .getByRole('group', { name: '檢視示例' })
      .getByRole('button', { name: '月', exact: true })
      .click();
    if (
      (await page
        .getByRole('group', { name: '檢視示例' })
        .getByRole('button', { name: '月', exact: true })
        .getAttribute('aria-pressed')) !== 'true'
    )
      throw Error('Segment choice is not exposed');
    const chip = page.getByRole('checkbox', { name: '個人活動示例' });
    const selectionBounds = () =>
      page.getByRole('group', { name: '檢視示例' }).evaluate((el) => {
        const parent = el.parentElement.getBoundingClientRect();
        return Array.from(el.querySelectorAll('button'), (button) => {
          const box = button.getBoundingClientRect();
          return { top: box.top - parent.top, height: box.height };
        });
      });
    await page.evaluate(() => document.fonts.ready);
    const checkedBounds = await selectionBounds();
    await chip.uncheck();
    const uncheckedBounds = await selectionBounds();
    if (JSON.stringify(checkedBounds) !== JSON.stringify(uncheckedBounds))
      throw Error('Filter selection shifts neighboring segment controls');
    await chip.focus();
    await page.keyboard.press('Space');
    if (!(await chip.isChecked())) throw Error('Filter is not operable from the keyboard');
    await page
      .getByRole('group', { name: '檢視示例' })
      .locator('..')
      .screenshot({ path: `output/playwright/selection-controls-${width}.png` });
    const colorTarget = await page.getByLabel('課程顏色示例', { exact: true }).boundingBox();
    if (colorTarget.width !== 64 || colorTarget.height !== 44)
      throw Error('Color picker target changes size in a column layout');
    await page
      .locator('.field')
      .filter({ has: page.getByLabel('課程顏色示例', { exact: true }) })
      .screenshot({ path: `output/playwright/color-input-${width}.png` });
    await page.getByText('表單與錯誤提示', { exact: true }).click();
    await page.getByRole('button', { name: '檢查示例', exact: true }).click();
    const field = page.getByRole('textbox', { name: '活動名稱示例' });
    const description = await field.getAttribute('aria-describedby');
    if (!description || (await field.getAttribute('aria-invalid')) !== 'true')
      throw Error('Field error is not associated');
    await field.fill('讀書');
    if (await field.getAttribute('aria-invalid'))
      throw Error('Corrected field retains stale error');
    await page.getByText('選單與操作回饋', { exact: true }).click();
    const trigger = page.getByRole('button', { name: '示例操作', exact: true });
    await trigger.click();
    await page.keyboard.press('End');
    if (
      !(await page
        .getByRole('menuitem', { name: '清除示例選取' })
        .evaluate((el) => el === document.activeElement))
    )
      throw Error('Menu does not support End');
    await page.keyboard.press('Escape');
    if (!(await trigger.evaluate((el) => el === document.activeElement)))
      throw Error('Menu Escape did not restore focus');
    await trigger.click();
    await page.getByRole('menuitem', { name: '清除示例選取' }).click();
    if (await chip.isChecked()) throw Error('Menu action did not run');
    await page.getByRole('button', { name: '復原', exact: true }).click();
    if (!(await chip.isChecked())) throw Error('Toast undo is not actionable');
    await page.getByRole('button', { name: '關閉提示', exact: true }).click();
    await page.getByText('狀態與載入', { exact: true }).click();
    await page.locator('.skeleton-example').scrollIntoViewIfNeeded();
    await page.screenshot({ path: `output/playwright/interaction-patterns-${width}.png` });
    if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth))
      throw Error('Patterns overflow');
    await page
      .getByRole('navigation', { name: '主要分頁' })
      .getByRole('button', { name: '首頁', exact: true })
      .click();
    await page.screenshot({ path: `output/playwright/compact-home-${width}.png` });
  }
  return {
    headerRemoved: true,
    settingsCollapsed: true,
    touchTargets: true,
    menuKeyboard: true,
    fieldErrors: true,
    actionableUndo: true,
  };
}
