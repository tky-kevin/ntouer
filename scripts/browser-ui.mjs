// Shared user paths, keeping each regression on the real settings/refresh controls.
export async function openSettings(page) {
  const dialog = page.getByRole('dialog', { name: '設定', exact: true });
  if (!(await dialog.isVisible()))
    await page.getByRole('button', { name: '開啟設定', exact: true }).click();
  await dialog.waitFor();
  return dialog;
}

export async function refresh(page) {
  const settings = await openSettings(page);
  await settings.getByRole('button', { name: '更新資料', exact: true }).click();
  await settings.waitFor({ state: 'hidden' });
}

export async function openPalette(page) {
  const palette = page
    .getByRole('dialog', { name: '設定', exact: true })
    .locator('details')
    .filter({ has: page.locator('summary', { hasText: '外觀配色' }) });
  if (
    (await palette.count()) &&
    !(await palette.getAttribute('open')) &&
    !(await palette.evaluate((el) => el.open))
  )
    await palette.locator('summary').click();
}

export async function refreshEnabled(page) {
  const settings = await openSettings(page);
  const enabled = await settings.getByRole('button', { name: '更新資料', exact: true }).isEnabled();
  await page.keyboard.press('Escape');
  await settings.waitFor({ state: 'hidden' });
  return enabled;
}
