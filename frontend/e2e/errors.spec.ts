import { truncate, writeFile } from 'node:fs/promises';

import { expect, test } from './fixtures';

import { SAMPLE_XLSX, uploadSample } from './helpers';

test.describe('upload errors', () => {
  test('rejects an unsupported file type before uploading', async ({ page }) => {
    await page.goto('/protect');
    await page.getByLabel('Drop a file here').setInputFiles({
      name: 'notes.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.from('%PDF-1.7'),
    });
    await expect(page.getByRole('alert')).toContainText(
      'Only .csv, .tsv, .txt, .xlsx and .xls files are supported',
    );
    await expect(page.getByRole('heading', { name: 'Upload a file' })).toBeVisible();
  });

  test('rejects a file over the size limit', async ({ page }, testInfo) => {
    const big = testInfo.outputPath('big.csv');
    await writeFile(big, '');
    await truncate(big, 201 * 1024 * 1024);
    await page.goto('/protect');
    await page.getByLabel('Drop a file here').setInputFiles(big);
    await expect(page.getByRole('alert')).toContainText('larger than 200 MB');
  });

  test('shows the backend message for a file that is not what it claims to be', async ({
    page,
  }) => {
    await page.goto('/protect');
    await page.getByLabel('Drop a file here').setInputFiles({
      name: 'fake.xlsx',
      mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      buffer: Buffer.from('this is plain text'),
    });
    await expect(page.getByRole('alert')).toContainText(
      'The file could not be read as a valid dataset.',
    );
    await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
  });
});

test.describe('workbooks', () => {
  test('shows the sheets of an Excel file and handles an empty one', async ({ page }) => {
    await uploadSample(page, SAMPLE_XLSX);
    const sheet = page.getByRole('combobox', { name: 'Sheet' });
    await expect(sheet).toContainText('Students (3 rows)');
    await sheet.click();
    await expect(page.getByRole('option', { name: /Notes/ })).toBeVisible();
    await page.getByRole('option', { name: /Notes/ }).click();
    await expect(page.getByRole('alert')).toContainText('The file contains no data.');
    await sheet.click();
    await page.getByRole('option', { name: /Students/ }).click();
    await expect(page.getByRole('table', { name: 'Preview of sample.xlsx' })).toBeVisible();
  });
});

test.describe('backend offline', () => {
  test('explains how to start the backend and recovers on retry', async ({ page }) => {
    await page.route('**/health', (route) => route.abort());
    await page.goto('/');
    await expect(page.getByText('Backend offline')).toBeVisible();
    await expect(page.getByRole('alert').first()).toContainText('npm run dev');
    await page.unroute('**/health');
    await page.getByRole('button', { name: 'Retry', exact: true }).click();
    await expect(page.getByText('Backend connected')).toBeVisible();
    await expect(page.getByRole('alert')).toHaveCount(0);
  });
});
