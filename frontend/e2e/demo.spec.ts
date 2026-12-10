import { expect, test } from './fixtures';
import { readFileSync } from 'node:fs';

import {
  RESTORED,
  SAMPLE_CSV,
  TOKEN,
  decryptWith,
  encryptAndDownload,
  reachProtect,
  uploadSample,
} from './helpers';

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
    await expect(page.getByText(TOKEN).first()).toBeVisible();
    await expect(
      page
        .getByRole('radiogroup', { name: 'Cipher for every sensitive column' })
        .getByRole('radio', { name: 'Fernet' }),
    ).toBeChecked();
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
    const protectedText = readFileSync(artifacts.protected, 'utf8').replace(/^\uFEFF/, '');
    const [header, firstRow] = protectedText.split(/\r?\n/);
    expect(header).toBe(readFileSync(SAMPLE_CSV, 'utf8').split(/\r?\n/)[0]);
    expect(firstRow?.split(',')[0]).toMatch(TOKEN);
    expect(firstRow?.split(',')[6]).toBe('AI');
    for (const value of RAW_VALUES) expect(protectedText).not.toContain(value);

    await decryptWith(page, artifacts.protected, { file: artifacts.key });
    await expect(page.getByText(RESTORED)).toBeVisible();
    await expect(page.getByText(/back to their original values/)).toBeVisible();
    const restored = page.getByRole('table', { name: 'Decrypted preview' });
    await expect(restored.getByRole('cell', { name: 'Ahmad Ibrahim' })).toBeVisible();
    await expect(restored.getByRole('cell', { name: '35202-1234567-1' })).toBeVisible();

    const pending = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download sample.decrypted.csv' }).click();
    const download = await pending;
    expect(download.suggestedFilename()).toBe('sample.decrypted.csv');
    await expect(page.getByText(/removed from the server/)).toBeVisible();

    await decryptWith(page, artifacts.protected, { text: artifacts.keyText });
    await expect(page.getByText(RESTORED)).toBeVisible();
  });

  test('every cipher opens again with the one key file', async ({ page }) => {
    await reachProtect(page);
    const choices = { name: 'Vigenère', cnic: 'RSA', phone: 'S-AES', email: 'Monoalphabetic' };
    for (const [column, cipher] of Object.entries(choices)) {
      await page
        .getByRole('radiogroup', { name: `Cipher for ${column}` })
        .getByRole('radio', { name: cipher })
        .click();
    }
    await expect(page.getByText(/Teaching cipher/).first()).toBeVisible();
    const artifacts = await encryptAndDownload(page);
    const keys = page.getByRole('list', { name: 'Keys in this file' });
    for (const cipher of ['Fernet', 'RSA', 'S-AES', 'Vigenère', 'Monoalphabetic']) {
      await expect(keys).toContainText(cipher);
    }
    const keyFile = JSON.parse(artifacts.keyText) as { keys: { algorithm: string }[] };
    expect(keyFile.keys.map((key) => key.algorithm)).toEqual([
      'fernet',
      'rsa',
      'saes',
      'vigenere',
      'monoalphabetic',
    ]);
    const firstRow = readFileSync(artifacts.protected, 'utf8').split(/\r?\n/)[1] ?? '';
    for (const value of RAW_VALUES) expect(firstRow).not.toContain(value);
    await decryptWith(page, artifacts.protected, { file: artifacts.key });
    await expect(page.getByText(RESTORED)).toBeVisible();
    const restored = page.getByRole('table', { name: 'Decrypted preview' });
    await expect(restored.getByRole('cell', { name: 'Ahmad Ibrahim' })).toBeVisible();
    await expect(restored.getByRole('cell', { name: '35202-1234567-1' })).toBeVisible();
  });

  test('a wrong key fails safely with one generic message', async ({ page }) => {
    await reachProtect(page);
    const artifacts = await encryptAndDownload(page);

    await decryptWith(page, artifacts.protected, { text: 'A'.repeat(43) + '=' });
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
