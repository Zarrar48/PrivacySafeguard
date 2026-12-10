import { expect, test, type Page } from './fixtures';

async function tabTo(page: Page, target: RegExp, limit = 250): Promise<void> {
  for (let attempt = 0; attempt < limit; attempt += 1) {
    await page.keyboard.press('Tab');
    const name = await page.evaluate(() => {
      const element = document.activeElement;
      return (element?.getAttribute('aria-label') ?? element?.textContent ?? '').trim();
    });
    if (target.test(name)) return;
  }
  throw new Error(`Could not reach ${String(target)} with the keyboard`);
}

async function press(page: Page, target: RegExp, key: 'Enter' | 'Space' = 'Enter'): Promise<void> {
  await tabTo(page, target);
  await page.keyboard.press(key);
}

test('the main flow works with the keyboard alone', async ({ page }) => {
  await page.goto('/');
  await press(page, /^Try with sample data$/);
  await expect(page.getByRole('heading', { name: 'Check your data' })).toBeVisible();

  await press(page, /^Find sensitive data$/);
  await expect(page.getByRole('table', { name: 'Detected sensitive columns' })).toBeVisible();

  await press(page, /^See the risk$/);
  await expect(page.getByRole('heading', { name: 'Privacy risk', exact: true })).toBeVisible();

  await press(page, /^Choose protection$/);
  await expect(
    page.getByRole('heading', { name: 'Choose how to protect each column' }),
  ).toBeVisible();

  const ciphers = page.getByRole('radiogroup', { name: 'Cipher for every sensitive column' });
  await tabTo(page, /^Fernet$/);
  await expect(ciphers.getByRole('radio', { name: 'Fernet' })).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(ciphers.getByRole('radio', { name: 'RSA' })).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(ciphers.getByRole('radio', { name: 'S-AES' })).toBeFocused();
  await page.keyboard.press('Space');
  await expect(ciphers.getByRole('radio', { name: 'S-AES' })).toBeChecked();

  await press(page, /^Continue to encryption$/);
  await expect(page.getByRole('heading', { name: 'Encrypt', exact: true })).toBeVisible();
  await press(page, /^Encrypt and create files$/);
  await expect(page.getByRole('heading', { name: 'Your files are ready' })).toBeVisible();
  await expect(page.getByRole('list', { name: 'Keys in this file' })).toContainText('S-AES');
  await expect(page.getByRole('button', { name: 'Download sample.encrypted.csv' })).toBeVisible();
});

test('focus is always visible', async ({ page }) => {
  await page.goto('/');
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'Skip to content' })).toBeFocused();
  await page.keyboard.press('Tab');
  const outline = await page.evaluate(() => {
    const style = getComputedStyle(document.activeElement!);
    return { style: style.outlineStyle, width: style.outlineWidth };
  });
  expect(outline.style).toBe('solid');
  expect(outline.width).toBe('2px');
});

test('the skip link moves focus to the main content', async ({ page }) => {
  await page.goto('/decrypt');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  await expect(page.locator('main')).toBeFocused();
});
