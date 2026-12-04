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
  await page.goto('/');
  await page.evaluate(async () => {
    await fetch('/v1/events/demo', { method: 'POST' });
    const body = await fetch('/v1/events/SAMPLE').then((response) => response.json()) as { event: { name: string; format: string; groups: { id: string; players: { id: string; role: string; name: string }[] }[] } };
    const group = body.event.groups[0]!;
    const scorer = group.players.find((player) => player.role === 'scorer')!;
    const joined = await fetch('/v1/events/SAMPLE/join', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ groupId: group.id, playerId: scorer.id, playerName: 'Casey' }),
    }).then((response) => response.json()) as { token: string; role: string; scorerName?: string };
    localStorage.setItem('coopr.event.session.v1', JSON.stringify({
      code: 'SAMPLE',
      eventName: body.event.name,
      format: body.event.format,
      groupId: group.id,
      playerId: scorer.id,
      name: 'Casey',
      role: joined.role,
      token: joined.token,
      scorerName: joined.scorerName ?? 'Casey',
    }));
  });
  await page.goto('/play');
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
});
