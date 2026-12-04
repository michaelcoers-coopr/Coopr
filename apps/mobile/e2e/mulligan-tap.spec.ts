import { expect, test } from '@playwright/test';

test('a collapsed mulligan is the control under the finger', async ({ page }, info) => {
  test.skip(info.project.name !== '390x844', 'geometry covers the other widths');
  test.setTimeout(120000);
  await page.addInitScript(() => {
    const sweep = () => {
      const toast = document.getElementById('error-toast');
      if (!toast) return;
      toast.style.setProperty('display', 'none', 'important');
      toast.style.setProperty('pointer-events', 'none', 'important');
    };
    setInterval(sweep, 100);
  });
  await page.goto('/event/join?code=SAMPLE');
  await page.getByRole('button', { name: 'Sample Team A' }).click({ timeout: 30000 });
  const name = page.getByLabel('Your name');
  if (await name.count()) await name.fill('Casey');
  await page.getByRole('button', { name: 'Be the scorer' }).click();
  const mulligan = page.getByRole('button', { name: /Mulligan \d+ of \d+/ });
  await expect(mulligan).toBeVisible({ timeout: 30000 });
  for (const [width, height] of [[320, 568], [390, 844], [430, 932]] as const) {
    await page.setViewportSize({ width, height });
    const hit = await mulligan.evaluate((node) => {
      const box = node.getBoundingClientRect();
      const target = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
      const own = target === node || (target != null && node.contains(target));
      return own ? '' : `${target?.getAttribute('aria-label') || target?.textContent || 'nothing'}`.slice(0, 40);
    });
    expect(hit, `${width}x${height}`).toBe('');
  }
  await mulligan.click();
  await page.goto('/event/join?code=SAMPLE');
  await page.getByRole('button', { name: 'Sample Team B' }).click();
  await page.getByRole('button', { name: 'Watch this team' }).click();
  await expect(page.getByText("You're only watching")).toBeVisible({ timeout: 30000 });
});
