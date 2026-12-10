import { expect, test, type Page } from './fixtures';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { TOKEN, decryptWith, encryptAndDownload, reachProtect, setTheme } from './helpers';

const OUT = fileURLToPath(new URL('../../docs/screenshots/', import.meta.url));
mkdirSync(OUT, { recursive: true });

async function shot(page: Page, name: string): Promise<void> {
  await page.waitForTimeout(700);
  await page.screenshot({ path: `${OUT}${name}.png` });
}

test('desktop screenshots in light and dark', async ({ page }) => {
  await setTheme(page, 'light');
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await shot(page, 'home-light');

  await reachProtect(page);
  await expect(page.getByText(TOKEN).first()).toBeVisible();
  await shot(page, 'protect-light');

  await page.emulateMedia({ colorScheme: 'dark' });
  await page.evaluate(() => {
    window.localStorage.setItem('pg-theme', 'dark');
    document.documentElement.setAttribute('data-theme', 'dark');
  });
  await shot(page, 'protect-dark');

  await page.evaluate(() => {
    window.localStorage.setItem('pg-theme', 'light');
    document.documentElement.setAttribute('data-theme', 'light');
  });
  const artifacts = await encryptAndDownload(page);

  await page.goto('/decrypt');
  await page.getByLabel('Drop the encrypted file').setInputFiles(artifacts.protected);
  await page.getByLabel('Drop the .key file').setInputFiles(artifacts.key);
  await shot(page, 'decrypt-light');

  await decryptWith(page, artifacts.protected, { text: 'A'.repeat(43) + '=' });
  await expect(page.getByRole('alert')).toContainText('Decryption failed');
  await shot(page, 'decrypt-failure-light');

  await page.goto('/history');
  await expect(page.getByRole('heading', { name: 'Unlock your key history' })).toBeVisible();
  await shot(page, 'history-locked-light');
});

test.describe('mobile', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('mobile protect screenshot', async ({ page }) => {
    await setTheme(page, 'light');
    await reachProtect(page);
    await expect(page.getByText(TOKEN).first()).toBeVisible();
    await shot(page, 'mobile-protect');
  });
});
