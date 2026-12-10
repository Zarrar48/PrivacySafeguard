import { expect, test, type Page } from './fixtures';
import { readFileSync } from 'node:fs';

import { RESTORED, encryptAndDownload, reachProtect } from './helpers';

const PASSWORD = 'e2e only passphrase';

test.use({ baseURL: 'http://localhost:4173' });

async function addVirtualAuthenticator(page: Page): Promise<void> {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('WebAuthn.enable');
  await cdp.send('WebAuthn.addVirtualAuthenticator', {
    options: {
      protocol: 'ctap2',
      transport: 'internal',
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      automaticPresenceSimulation: true,
    },
  });
}

async function unlockOrSetUp(page: Page): Promise<void> {
  await expect(page.getByRole('heading', { name: 'Unlock your key history' })).toBeVisible();
  const setUp = page.getByRole('button', { name: /^Set up / });
  if (await setUp.isVisible()) {
    await expect(setUp).toBeEnabled();
    await setUp.click();
    await expect(page.getByText(/^Unlocked\. Locks again in/)).toBeVisible();
    await page.getByRole('button', { name: 'Set password' }).click();
    await page.getByLabel('New password').fill(PASSWORD);
    await page.getByLabel('Repeat password').fill(PASSWORD);
    await page.getByRole('button', { name: 'Save password' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    return;
  }
  await page.getByRole('button', { name: 'Use password' }).click();
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Unlock', exact: true }).click();
  await page.getByRole('button', { name: /^Add / }).click();
  await expect(page.getByText('Device lock is set up.', { exact: true })).toBeVisible();
}

test('the device lock guards saved keys, which then open the file', async ({ page }) => {
  await addVirtualAuthenticator(page);
  await reachProtect(page);
  const artifacts = await encryptAndDownload(page);

  const nav = page.getByRole('navigation', { name: 'Primary' });
  await nav.getByRole('link', { name: 'History' }).click();
  await unlockOrSetUp(page);
  const saved = page.getByRole('list', { name: 'Saved keys' }).getByRole('listitem').first();
  await expect(saved.getByRole('heading', { name: 'sample.csv' })).toBeVisible();
  const pending = page.waitForEvent('download');
  await saved.getByRole('button', { name: 'Download sample.key' }).click();
  const download = await pending;
  const path = await download.path();
  expect(readFileSync(path, 'utf8').trim()).toBe(artifacts.keyText);

  await page.getByRole('button', { name: 'Lock now' }).click();
  await page.getByRole('button', { name: /^Unlock with / }).click();
  await expect(page.getByText(/^Unlocked\. Locks again in/)).toBeVisible();

  await nav.getByRole('link', { name: 'Decrypt' }).click();
  await page.getByLabel('Drop the encrypted file').setInputFiles(artifacts.protected);
  await page.getByRole('tab', { name: 'Saved key' }).click();
  await expect(page.getByRole('heading', { name: 'Use a saved key' })).toBeVisible();
  await page.getByRole('button', { name: /^Unlock with / }).click();
  await expect(page.getByText(/picks the saved key that matches/)).toBeVisible();
  await page.getByRole('button', { name: 'Decrypt', exact: true }).click();
  await expect(page.getByText(RESTORED)).toBeVisible();

  await page.reload();
  await page.getByRole('tab', { name: 'Saved key' }).click();
  await expect(page.getByRole('heading', { name: 'Use a saved key' })).toBeVisible();
});

test('leaving the history page locks it again', async ({ page }) => {
  await addVirtualAuthenticator(page);
  await page.goto('/history');
  await unlockOrSetUp(page);
  await expect(page.getByText(/or when you leave this page/)).toBeVisible();
  const nav = page.getByRole('navigation', { name: 'Primary' });
  await nav.getByRole('link', { name: 'Home' }).click();
  await nav.getByRole('link', { name: 'History' }).click();
  await expect(page.getByRole('heading', { name: 'Unlock your key history' })).toBeVisible();
});

test.describe('first run', () => {
  test.use({ lockPrompt: 'show' });

  test('asks for a lock, and a skip lasts until the next visit', async ({ page, context }) => {
    const status = { configured: false, passkeys: 0, password: false, unlocked: false };
    await context.route('**/api/v1/vault', (route) =>
      route.fulfill({ json: { ...status, expires_at: null } }),
    );
    await page.goto('/');
    const dialog = page.getByRole('dialog', { name: 'Lock your key history' });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('button', { name: /^Set up / })).toBeVisible();
    await dialog.getByRole('button', { name: 'Skip for now' }).click();
    await expect(dialog).toHaveCount(0);
    await page.reload();
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.getByRole('dialog')).toHaveCount(0);

    const next = await context.newPage();
    await next.goto('/protect');
    await expect(next.getByRole('dialog', { name: 'Lock your key history' })).toBeVisible();
  });
});
