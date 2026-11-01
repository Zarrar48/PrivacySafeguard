import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';

import { SAMPLE_CSV, decryptWith, encryptAndDownload, reachProtect, uploadSample } from './helpers';

const RAW_VALUES = ['35202-1234567-1', 'ahmad@example.com', 'Ahmad Ibrahim', '+92 301 1234567'];

test.describe('demo script', () => {
  test('upload, detect, score, protect, encrypt, download and decrypt', async ({ page }) => {
    await uploadSample(page);
    const preview = page.getByRole('table', { name: 'Preview of sample.csv' });
    await expect(preview.getByRole('cell', { name: '35202-1234567-1' })).toBeVisible();
    await expect(page.getByText('Rows', { exact: true })).toBeVisible();

    await page.getByRole('button', { name: 'Find sensitive data' }).click();
    const entities = page.getByRole('table', { name: 'Detected sensitive columns' });
    await expect(entities.getByText('CNIC', { exact: true }).first()).toBeVisible();
    for (const stamp of ['PHONE', 'EMAIL', 'NAME']) {
      await expect(entities.getByText(stamp, { exact: true })).toBeVisible();
    }

    await page.getByRole('button', { name: 'See the risk' }).click();
    const before = page.getByRole('meter', { name: 'Privacy risk score' });
    await expect(page.getByText(/Critical risk|High risk/)).toBeVisible();
    expect(Number(await before.getAttribute('aria-valuenow'))).toBeGreaterThanOrEqual(76);

    await page.getByRole('button', { name: 'Choose protection' }).click();
    await expect(page.getByText('35202-*******-*')).toBeVisible();
    await expect(page.getByRole('radio', { name: 'Recommended' })).toBeChecked();
    const projected = page.getByRole('meter', { name: 'Privacy risk score' });
    await expect
      .poll(async () => Number(await projected.getAttribute('aria-valuenow')))
      .toBeLessThanOrEqual(50);

    const artifacts = await encryptAndDownload(page);
    await expect(
      page.getByText(/Risk dropped from \d+ \(Critical\) to \d+ \((Low|Medium)\)/),
    ).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Audit summary' })).toBeVisible();
    const audit = readFileSync(artifacts.audit, 'utf8');
    for (const value of RAW_VALUES) expect(audit).not.toContain(value);
    expect(readFileSync(artifacts.encrypted).subarray(0, 8).toString()).toBe('PGUARD1\n');

    await decryptWith(page, artifacts.encrypted, { file: artifacts.key });
    await expect(page.getByText('Decrypted 3 rows and 8 columns.')).toBeVisible();
    await expect(page.getByText(/not the original/)).toBeVisible();
    const restored = page.getByRole('table', { name: 'Decrypted preview' });
    await expect(restored.getByRole('cell', { name: 'USER_001' })).toBeVisible();
    for (const value of RAW_VALUES) await expect(page.getByText(value)).toHaveCount(0);

    const pending = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download sample.csv' }).click();
    const download = await pending;
    expect(download.suggestedFilename()).toBe('sample.csv');
    await expect(page.getByText(/removed from the server/)).toBeVisible();

    await decryptWith(page, artifacts.encrypted, { text: artifacts.keyText });
    await expect(page.getByText('Decrypted 3 rows and 8 columns.')).toBeVisible();
  });

  test('a wrong key fails safely with one generic message', async ({ page }) => {
    await reachProtect(page);
    const artifacts = await encryptAndDownload(page);

    await decryptWith(page, artifacts.encrypted, { text: 'A'.repeat(43) + '=' });
    const alert = page.getByRole('alert');
    await expect(alert).toContainText(
      'Decryption failed. Check the file and the key and try again.',
    );
    await expect(page.getByRole('img', { name: 'Decryption failed' })).toBeVisible();
    await expect(alert).not.toContainText(/signature|padding|invalid token|tamper/i);

    await page.getByRole('tab', { name: 'Paste key' }).click();
    await page.getByLabel('Key text').fill('not even a key');
    await page.getByRole('button', { name: 'Decrypt' }).click();
    await expect(alert).toContainText(
      'Decryption failed. Check the file and the key and try again.',
    );
  });

  test('the home page loads the sample file into the workflow', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Try with sample data' }).click();
    await expect(page).toHaveURL(/\/protect$/);
    await expect(page.getByRole('heading', { name: 'Check your data' })).toBeVisible();
    expect(readFileSync(SAMPLE_CSV, 'utf8')).toContain('Ahmad Ibrahim');
  });
});
