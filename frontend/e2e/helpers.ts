import { expect, type Download, type Locator, type Page } from '@playwright/test';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const SAMPLE_DIR = fileURLToPath(new URL('../../sample_data/', import.meta.url));
export const SAMPLE_CSV = join(SAMPLE_DIR, 'sample.csv');
export const SAMPLE_XLSX = join(SAMPLE_DIR, 'sample.xlsx');

export const TOKEN = /^PG1\.[0-9a-f]{12}\./;
export const RESTORED = 'Restored 21 values in 7 columns across 3 rows.';

export interface Artifacts {
  protected: string;
  key: string;
  keyText: string;
  audit: string;
}

export async function setTheme(page: Page, theme: 'light' | 'dark'): Promise<void> {
  await page.addInitScript((value) => {
    window.localStorage.setItem('pg-theme', value);
  }, theme);
}

export async function uploadSample(page: Page, path = SAMPLE_CSV): Promise<void> {
  await page.goto('/protect');
  await page.getByLabel('Drop a file here').setInputFiles(path);
  await expect(page.getByRole('heading', { name: 'Check your data' })).toBeVisible();
}

export async function goToStep(page: Page, button: string, heading: string): Promise<void> {
  await page.getByRole('button', { name: button }).click();
  await expect(page.getByRole('heading', { name: heading, exact: true })).toBeVisible();
}

// A table on wide screens, one card per column below 1024 pixels.
export function detectedColumns(page: Page): Locator {
  const name = 'Detected sensitive columns';
  return page.getByRole('table', { name }).or(page.getByRole('list', { name }));
}

export async function reachProtect(page: Page): Promise<void> {
  await uploadSample(page);
  await goToStep(page, 'Find sensitive data', 'What was found');
  await expect(detectedColumns(page)).toBeVisible();
  await goToStep(page, 'See the risk', 'Privacy risk');
  await goToStep(page, 'Choose protection', 'Choose how to protect each column');
}

async function saveDownload(download: Download, directory: string): Promise<string> {
  const target = join(directory, download.suggestedFilename());
  await download.saveAs(target);
  return target;
}

export async function encryptAndDownload(page: Page): Promise<Artifacts> {
  await goToStep(page, 'Continue to encryption', 'Encrypt');
  await page.getByRole('button', { name: 'Encrypt and create files' }).click();
  await expect(page.getByRole('heading', { name: 'Your files are ready' })).toBeVisible();
  const directory = mkdtempSync(join(tmpdir(), 'pg-e2e-'));
  const download = async (name: string): Promise<string> => {
    const pending = page.waitForEvent('download');
    await page.getByRole('button', { name }).click();
    return saveDownload(await pending, directory);
  };
  const protectedFile = await download('Download sample.encrypted.csv');
  const key = await download('Download sample.key');
  const audit = await download('Download sample.audit.json');
  return { protected: protectedFile, key, keyText: readFileSync(key, 'utf8').trim(), audit };
}

export async function decryptWith(
  page: Page,
  file: string,
  key: { file: string } | { text: string },
): Promise<void> {
  await page.goto('/decrypt');
  await page.getByLabel('Drop the encrypted file').setInputFiles(file);
  if ('file' in key) {
    await page.getByLabel('Drop the .key file').setInputFiles(key.file);
  } else {
    await page.getByRole('tab', { name: 'Paste key' }).click();
    await page.getByLabel('Key text').fill(key.text);
  }
  await page.getByRole('button', { name: 'Decrypt' }).click();
}
