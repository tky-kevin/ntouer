// Isolated design-system checks; no school data.
async function verify(page) {
  await page.route('**/api/v1/**', (r) =>
    r.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({ data: { authenticated: false } }),
    }),
  );
  await page.goto('http://127.0.0.1:4173');
  await page.getByRole('button', { name: '開啟設定', exact: true }).click();
  await ui.openPalette(page);
  await page.getByRole('button', { name: '查看設計系統' }).click();
  await page.locator('dialog').waitFor({ state: 'hidden' });
  for (const [width, height] of [
    [399, 799],
    [1366, 900],
  ]) {
    await page.setViewportSize({ width, height });
    for (const name of ['日光奶黃', '海港冰藍']) {
      await page.getByRole('button', { name, exact: true }).click();
      await page.locator('.checkbox-row').scrollIntoViewIfNeeded();
      const delta = await page.locator('.checkbox-row').evaluate((el) => {
        const a = el.querySelector('input').getBoundingClientRect(),
          b = el.querySelector('span').getBoundingClientRect();
        return Math.abs(a.y + a.height / 2 - b.y - b.height / 2);
      });
      if (delta > 1) throw Error('Checkbox misaligned ' + delta);
      const accent = await page.evaluate(() =>
        getComputedStyle(document.documentElement).getPropertyValue('--accent').trim(),
      );
      if ((await page.getByLabel('課程顏色示例', { exact: true }).inputValue()) !== accent)
        throw Error('Color preview stale');
      await page.screenshot({ path: `output/system-alignment-${width}-${name}.png` });
    }
    await page
      .getByRole('navigation', { name: '分頁互動示例' })
      .getByRole('button', { name: '課表', exact: true })
      .click();
    if ((await page.locator('.navigation-example').getAttribute('data-active')) !== 'timetable')
      throw Error('Preview not interactive');
    if (
      (await page
        .locator('.navigation-example')
        .evaluate((el) => getComputedStyle(el, '::before').clipPath)) === 'none'
    )
      throw Error('Missing parallelogram');
    await page.locator('.navigation-example').scrollIntoViewIfNeeded();
    await page.screenshot({ path: `output/system-tabs-${width}.png` });
    if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth))
      throw Error('Horizontal overflow');
  }
  await page.locator('.checkbox-row span').click();
  if (await page.getByRole('checkbox', { name: '跟隨主題' }).isChecked())
    throw Error('Label not interactive');
  await page.locator('.checkbox-row span').click();
  await page.getByText(/彈窗進場 280ms、退場 170ms/).waitFor();
  if (
    await page
      .locator('.token-swatches code')
      .allTextContents()
      .then((v) => !v.includes('--accent-text') || !v.includes('--on-accent'))
  )
    throw Error('Missing color tokens');
  return {
    alignment: true,
    labelToggle: true,
    liveThemePreview: true,
    actualMotionValues: true,
    mobileDesktop: true,
  };
}
