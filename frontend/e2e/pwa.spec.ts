import { expect, test } from './fixtures';

test.use({ serviceWorkers: 'allow' });

test('the manifest makes PrivacyGuard installable', async ({ request }) => {
  const response = await request.get('/manifest.webmanifest');
  expect(response.ok()).toBe(true);
  const manifest = (await response.json()) as {
    id: string;
    start_url: string;
    display: string;
    icons: { sizes: string; purpose: string }[];
    shortcuts: { url: string }[];
  };
  expect(manifest.id).toBe('/');
  expect(manifest.start_url).toBe('/');
  expect(manifest.display).toBe('standalone');
  const sizes = manifest.icons.filter((icon) => icon.purpose === 'any').map((icon) => icon.sizes);
  expect(sizes).toEqual(expect.arrayContaining(['192x192', '512x512']));
  expect(manifest.shortcuts.map((shortcut) => shortcut.url)).toEqual([
    '/protect',
    '/decrypt',
    '/history',
  ]);
});

test('the service worker keeps the app shell offline and never caches the API', async ({
  page,
  context,
}) => {
  await page.goto('/');
  const script = await page.evaluate(async () => {
    const registration = await navigator.serviceWorker.ready;
    return registration.active?.scriptURL ?? '';
  });
  expect(script).toMatch(/\/sw\.js$/);
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.getByText('Backend connected')).toBeVisible();

  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  const cached = await page.evaluate(async () => {
    const names = await caches.keys();
    const urls = await Promise.all(
      names.map(async (name) => (await (await caches.open(name)).keys()).map((r) => r.url)),
    );
    return urls.flat().map((url) => new URL(url).pathname);
  });
  expect(cached).toContain('/');
  expect(cached.some((path) => path.startsWith('/assets/'))).toBe(true);
  expect(cached.filter((path) => path.startsWith('/api') || path === '/health')).toEqual([]);
  await context.setOffline(false);
});

test('the install button explains how to install on this device', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Install app' }).click();
  const dialog = page.getByRole('dialog', { name: 'Install PrivacyGuard' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('heading', { name: 'Computer with Chrome' })).toBeVisible();
  await dialog.getByRole('button', { name: 'Done' }).click();
  await expect(dialog).toHaveCount(0);
});
