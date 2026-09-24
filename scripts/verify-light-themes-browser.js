// Synthetic offline workspace; no academic calls.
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
  for (const [name, id] of [
    ['日光奶黃', 'daylight'],
    ['晴海青綠', 'seafoam'],
    ['白紙靛藍', 'paper'],
  ]) {
    await page.getByRole('button', { name, exact: true }).click();
    if ((await page.evaluate(() => document.documentElement.dataset.theme)) !== id)
      throw Error('Preset not applied');
    if (
      (await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme)) !==
      'light'
    )
      throw Error('Native controls not light');
  }
  await page.getByRole('button', { name: /自訂調色盤/ }).click();
  await page.getByLabel('背景色', { exact: true }).fill('#ffffff');
  await page.getByLabel('強調色', { exact: true }).fill('#e5c52a');
  for (const [width, height] of [
    [399, 799],
    [1366, 900],
  ]) {
    await page.setViewportSize({ width, height });
    await page.locator('.palette-preview').scrollIntoViewIfNeeded();
    const fill = await page
      .locator('.preview-action')
      .evaluate((el) => getComputedStyle(el).backgroundColor);
    if (fill !== 'rgb(229, 197, 42)') throw Error('Yellow changed ' + fill);
    if (
      (await page.locator('.preview-action').evaluate((el) => getComputedStyle(el).color)) !==
      'rgb(0, 0, 0)'
    )
      throw Error('Yellow label unreadable');
    await page.screenshot({ path: `output/light-palette-${width}.png` });
    if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth))
      throw Error('Page overflow');
  }
  await page.getByRole('button', { name: '套用自訂配色', exact: true }).click();
  await page.reload();
  await page.getByRole('button', { name: '開啟設定', exact: true }).waitFor();
  await page.waitForFunction(() => document.documentElement.dataset.theme === 'custom');
  if (
    (await page.evaluate(() =>
      getComputedStyle(document.documentElement).getPropertyValue('--accent').trim(),
    )) !== '#e5c52a'
  )
    throw Error('Saved color changed');
  await page.getByRole('button', { name: '開啟設定', exact: true }).click();
  await ui.openPalette(page);
  await page.getByRole('button', { name: '日光奶黃', exact: true }).click();
  await page.getByRole('button', { name: '關閉', exact: true }).click();
  await page.locator('dialog').waitFor({ state: 'hidden' });
  await page.setViewportSize({ width: 399, height: 799 });
  await page.screenshot({ path: 'output/light-home.png' });
  await page.getByRole('button', { name: '開啟設定', exact: true }).click();
  await ui.openPalette(page);
  await page.getByRole('button', { name: '海港冰藍', exact: true }).click();
  if (
    (await page.evaluate(() =>
      getComputedStyle(document.documentElement).getPropertyValue('--accent').trim(),
    )) !== '#80d8f7'
  )
    throw Error('Dark theme retained override');
  return {
    lightPresets: 3,
    originalYellow: true,
    readableLabels: true,
    reloadPersists: true,
    darkRestored: true,
  };
}
