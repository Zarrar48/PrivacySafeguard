import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from './fixtures';

import {
  RESTORED,
  TOKEN,
  decryptWith,
  encryptAndDownload,
  goToStep,
  reachProtect,
  setTheme,
  uploadSample,
} from './helpers';

const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

async function audit(page: Page, label: string): Promise<void> {
  await page.waitForTimeout(450);
  const results = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  const blocking = results.violations.filter(
    (violation) => violation.impact === 'serious' || violation.impact === 'critical',
  );
  const summary = blocking.map((violation) => ({
    id: violation.id,
    impact: violation.impact,
    nodes: violation.nodes.slice(0, 3).map((node) => node.target.join(' ')),
  }));
  expect(summary, `${label}: serious or critical violations`).toEqual([]);
}

for (const theme of ['light', 'dark'] as const) {
  test.describe(`accessibility, ${theme} theme`, () => {
    test.beforeEach(async ({ page }) => {
      await setTheme(page, theme);
    });

    test('public pages', async ({ page }) => {
      await page.goto('/');
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await audit(page, 'home');
      await page.goto('/decrypt');
      await audit(page, 'decrypt idle');
      await page.getByRole('tab', { name: 'Saved key' }).click();
      await expect(page.getByRole('heading', { name: 'Use a saved key' })).toBeVisible();
      await audit(page, 'decrypt saved key');
      await page.goto('/history');
      await expect(page.getByRole('heading', { name: 'Unlock your key history' })).toBeVisible();
      await audit(page, 'history locked');
      await page.goto('/missing-page');
      await expect(page.getByRole('heading', { name: 'This page does not exist' })).toBeVisible();
      await audit(page, 'not found');
      await page.goto('/protect');
      await audit(page, 'upload step');
    });

    test('every workflow step', async ({ page }) => {
      await uploadSample(page);
      await audit(page, 'preview');
      await goToStep(page, 'Find sensitive data', 'What was found');
      await expect(page.getByRole('table', { name: 'Detected sensitive columns' })).toBeVisible();
      await audit(page, 'detect');
      await goToStep(page, 'See the risk', 'Privacy risk');
      await audit(page, 'risk');
      await goToStep(page, 'Choose protection', 'Choose how to protect each column');
      await expect(page.getByText(TOKEN).first()).toBeVisible();
      await audit(page, 'protect');
      const artifacts = await encryptAndDownload(page);
      await audit(page, 'download');
      await decryptWith(page, artifacts.protected, { text: 'A'.repeat(43) + '=' });
      await expect(page.getByRole('alert')).toContainText('Decryption failed');
      await audit(page, 'decrypt failure');
      await decryptWith(page, artifacts.protected, { file: artifacts.key });
      await expect(page.getByText(RESTORED)).toBeVisible();
      await audit(page, 'decrypt success');
    });

    test('offline banner', async ({ page }) => {
      await page.route('**/health', (route) => route.abort());
      await page.goto('/');
      await expect(page.getByText('Backend offline')).toBeVisible();
      await audit(page, 'offline');
    });
  });
}

test('the protection step is reachable and audited at the encrypt confirmation', async ({
  page,
}) => {
  await reachProtect(page);
  await goToStep(page, 'Continue to encryption', 'Encrypt');
  await audit(page, 'encrypt confirmation');
});
