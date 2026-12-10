import { copyFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { expect, test, type Page } from './fixtures';

import {
  TOKEN,
  detectedColumns,
  encryptAndDownload,
  goToStep,
  reachProtect,
  uploadSample,
} from './helpers';

const WIDTHS = [320, 375, 768, 1280, 1920];
const PHONES = [320, 375];
const TOUCH_SELECTOR =
  'button:not([disabled]), [role="radio"], [role="tab"], [role="combobox"], a[href], input:not([type="file"]), textarea';
const LONG_NAME = 'quarterly-customer-records-export-final-version.encrypted.csv';

async function expectNoSidewaysScroll(page: Page, label: string): Promise<void> {
  await page.waitForTimeout(400);
  const overflow = await page.evaluate(() => ({
    scroll: document.documentElement.scrollWidth,
    view: document.documentElement.clientWidth,
  }));
  expect(overflow.scroll, `${label}: horizontal page scroll`).toBeLessThanOrEqual(overflow.view);
}

// Inline text links are exempt from the target size, as in WCAG 2.5.8.
async function smallTargets(page: Page): Promise<string[]> {
  return page.evaluate((selector) => {
    const small: string[] = [];
    document.querySelectorAll<HTMLElement>(selector).forEach((element) => {
      const box = element.getBoundingClientRect();
      const style = getComputedStyle(element);
      const hidden = style.visibility === 'hidden' || style.display === 'none' || box.width === 0;
      const srOnly = element.closest('.sr-only') !== null || element.classList.contains('sr-only');
      const inert = element.getAttribute('aria-hidden') === 'true';
      const inline = element.tagName === 'A' && style.display === 'inline';
      if (hidden || srOnly || inert || inline) return;
      if (element.getAttribute('role') === 'switch') {
        element.scrollIntoView({ block: 'center' });
        const centre = element.getBoundingClientRect();
        const reach = (offset: number): Element | null =>
          document.elementFromPoint(
            centre.left + centre.width / 2,
            centre.top + centre.height / 2 + offset,
          );
        if (reach(-20) === element && reach(20) === element) return;
      }
      if (box.height < 43.5 || box.width < 43.5)
        small.push(
          `${element.tagName} "${element.getAttribute('aria-label') ?? element.textContent?.trim().slice(0, 24) ?? ''}" in ${element.closest('section,header,nav,div[role]')?.getAttribute('aria-label') ?? 'page'} ${Math.round(box.width)}x${Math.round(box.height)}`,
        );
    });
    return small;
  }, TOUCH_SELECTOR);
}

// Page controls must not cover each other; pinned bars and toasts float above.
async function overlappingControls(page: Page): Promise<string[]> {
  return page.evaluate((selector) => {
    const modal = document.querySelector('[role="dialog"]');
    const pinned = (element: Element): boolean =>
      element.closest('header, nav, [role="region"]') !== null;
    const controls = [...document.querySelectorAll<HTMLElement>(selector)].filter((element) => {
      const box = element.getBoundingClientRect();
      const shown = box.width > 0 && box.height > 0 && !element.closest('.sr-only');
      return shown && !pinned(element) && (modal === null || modal.contains(element));
    });
    const clashes: string[] = [];
    controls.forEach((first, index) => {
      controls.slice(index + 1).forEach((second) => {
        if (first.contains(second) || second.contains(first)) return;
        const a = first.getBoundingClientRect();
        const b = second.getBoundingClientRect();
        const across = Math.min(a.right, b.right) - Math.max(a.left, b.left);
        const down = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
        if (across > 2 && down > 2)
          clashes.push(`${first.textContent?.trim() ?? ''} / ${second.textContent?.trim() ?? ''}`);
      });
    });
    return clashes;
  }, TOUCH_SELECTOR);
}

async function decryptLongNamedFile(page: Page, protectedFile: string, key: string): Promise<void> {
  const renamed = join(mkdtempSync(join(tmpdir(), 'pg-e2e-long-')), LONG_NAME);
  copyFileSync(protectedFile, renamed);
  await page.goto('/decrypt');
  await page.getByLabel('Drop the encrypted file').setInputFiles(renamed);
  await page.getByLabel('Drop the .key file').setInputFiles(key);
  await expect(page.getByText(LONG_NAME).first()).toBeAttached();
}

for (const width of WIDTHS) {
  test.describe(`${String(width)} px wide`, () => {
    test.use({ viewport: { width, height: 900 } });

    test('pages and workflow steps fit the screen', async ({ page }) => {
      for (const path of ['/', '/decrypt', '/history', '/missing']) {
        await page.goto(path);
        await expectNoSidewaysScroll(page, path);
      }
      await uploadSample(page);
      await expectNoSidewaysScroll(page, 'preview');
      await goToStep(page, 'Find sensitive data', 'What was found');
      await expect(detectedColumns(page)).toBeVisible();
      await expectNoSidewaysScroll(page, 'detect');
      await goToStep(page, 'See the risk', 'Privacy risk');
      await expectNoSidewaysScroll(page, 'risk');
      await goToStep(page, 'Choose protection', 'Choose how to protect each column');
      await expect(page.getByText(TOKEN).first()).toBeVisible();
      await expectNoSidewaysScroll(page, 'protect');
      const artifacts = await encryptAndDownload(page);
      await expectNoSidewaysScroll(page, 'download');
      await decryptLongNamedFile(page, artifacts.protected, artifacts.key);
      await expectNoSidewaysScroll(page, 'decrypt with a long file name');
      await page.getByRole('button', { name: 'Decrypt', exact: true }).click();
      await expect(page.getByRole('heading', { name: 'Your file is open' })).toBeVisible();
      await expectNoSidewaysScroll(page, 'decrypted');
    });
  });
}

for (const width of PHONES) {
  test.describe(`phone layout at ${String(width)} px`, () => {
    test.use({ viewport: { width, height: 740 }, hasTouch: true, isMobile: true });

    test('a slim header and a tab bar pinned to the bottom', async ({ page }) => {
      await page.goto('/');
      const header = await page.getByRole('banner').boundingBox();
      expect(header?.height ?? 0).toBeLessThan(80);
      const nav = page.getByRole('navigation', { name: 'Primary' });
      const bar = await nav.boundingBox();
      expect(Math.round((bar?.y ?? 0) + (bar?.height ?? 0))).toBe(740);
      for (const name of ['Home', 'Protect & Encrypt', 'Decrypt', 'History'])
        await expect(nav.getByRole('link', { name })).toBeVisible();
      await page.evaluate(() => {
        window.scrollTo(0, 1500);
      });
      await page.waitForTimeout(300);
      const pinned = await nav.boundingBox();
      expect(Math.round((pinned?.y ?? 0) + (pinned?.height ?? 0))).toBe(740);
      await nav.getByRole('link', { name: 'Protect & Encrypt' }).click();
      await expect(page).toHaveURL(/\/protect$/);
      await expect(nav.getByRole('link', { name: 'Protect & Encrypt' })).toHaveAttribute(
        'aria-current',
        'page',
      );
    });

    test('controls are at least 44 pixels and never overlap', async ({ page }) => {
      const check = async (label: string): Promise<void> => {
        await page.waitForTimeout(400);
        expect(await smallTargets(page), `${label}: small targets`).toEqual([]);
        expect(await overlappingControls(page), `${label}: overlapping controls`).toEqual([]);
      };
      await page.goto('/');
      await check('home');
      await page.getByRole('button', { name: 'Install app' }).click();
      await check('install dialog');
      await page.keyboard.press('Escape');
      await uploadSample(page);
      await check('preview');
      await goToStep(page, 'Find sensitive data', 'What was found');
      await expect(page.getByRole('list', { name: 'Detected sensitive columns' })).toBeVisible();
      await check('detect');
      await goToStep(page, 'See the risk', 'Privacy risk');
      await check('risk');
      await goToStep(page, 'Choose protection', 'Choose how to protect each column');
      await expect(page.getByText(TOKEN).first()).toBeVisible();
      await check('protect');
      const artifacts = await encryptAndDownload(page);
      await check('download');
      await decryptLongNamedFile(page, artifacts.protected, artifacts.key);
      await check('decrypt');
      await page.getByRole('tab', { name: 'Paste key' }).click();
      await check('paste key');
      await page.goto('/history');
      await check('history');
    });
  });
}

test.describe('tablet layout', () => {
  test.use({ viewport: { width: 768, height: 1024 }, hasTouch: true, isMobile: true });

  test('the navigation sits under the logo and controls stay touch sized', async ({ page }) => {
    await reachProtect(page);
    const header = await page.getByRole('banner').boundingBox();
    const nav = await page.getByRole('navigation', { name: 'Primary' }).boundingBox();
    expect(header?.height ?? 0).toBeLessThan(150);
    expect(nav?.y ?? 0).toBeGreaterThan(40);
    expect((nav?.y ?? 0) + (nav?.height ?? 0)).toBeLessThanOrEqual(
      (header?.y ?? 0) + (header?.height ?? 0),
    );
    expect(await smallTargets(page)).toEqual([]);
  });
});
