import { expect, test, type Page } from '@playwright/test';

import { goToStep, uploadSample } from './helpers';

const WIDTHS = [375, 768, 1280, 1920];
const TOUCH_SELECTOR =
  'button:not([disabled]), [role="radio"], [role="tab"], [role="combobox"], a[href], input:not([type="file"]), textarea';

async function expectNoSidewaysScroll(page: Page, label: string): Promise<void> {
  await page.waitForTimeout(400);
  const overflow = await page.evaluate(() => ({
    scroll: document.documentElement.scrollWidth,
    view: document.documentElement.clientWidth,
  }));
  expect(overflow.scroll, `${label}: horizontal page scroll`).toBeLessThanOrEqual(overflow.view);
}

async function smallTargets(page: Page): Promise<string[]> {
  return page.evaluate((selector) => {
    const small: string[] = [];
    document.querySelectorAll<HTMLElement>(selector).forEach((element) => {
      const box = element.getBoundingClientRect();
      const style = getComputedStyle(element);
      const hidden = style.visibility === 'hidden' || style.display === 'none' || box.width === 0;
      const srOnly = element.closest('.sr-only') !== null || element.classList.contains('sr-only');
      const inert = element.getAttribute('aria-hidden') === 'true';
      if (hidden || srOnly || inert) return;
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
      if (box.height < 43.5)
        small.push(
          `${element.tagName} "${element.getAttribute('aria-label') ?? element.textContent?.trim().slice(0, 24) ?? ''}" in ${element.closest('section,header,nav,div[role]')?.getAttribute('aria-label') ?? 'page'} ${Math.round(box.width)}x${Math.round(box.height)}`,
        );
    });
    return small;
  }, TOUCH_SELECTOR);
}

for (const width of WIDTHS) {
  test.describe(`${String(width)} px wide`, () => {
    test.use({ viewport: { width, height: 900 } });

    test('pages and workflow steps fit the screen', async ({ page }) => {
      for (const path of ['/', '/decrypt', '/missing']) {
        await page.goto(path);
        await expectNoSidewaysScroll(page, path);
      }
      await uploadSample(page);
      await expectNoSidewaysScroll(page, 'preview');
      await goToStep(page, 'Find sensitive data', 'What was found');
      await expect(page.getByRole('table', { name: 'Detected sensitive columns' })).toBeVisible();
      await expectNoSidewaysScroll(page, 'detect');
      await goToStep(page, 'See the risk', 'Privacy risk');
      await expectNoSidewaysScroll(page, 'risk');
      await goToStep(page, 'Choose protection', 'Choose how to protect each column');
      await expect(page.getByText('35202-*******-*')).toBeVisible();
      await expectNoSidewaysScroll(page, 'protect');
      await goToStep(page, 'Continue to encryption', 'Encrypt');
      await page.getByRole('button', { name: 'Encrypt and create files' }).click();
      await expect(page.getByRole('heading', { name: 'Your files are ready' })).toBeVisible();
      await expectNoSidewaysScroll(page, 'download');
    });
  });
}

test.describe('touch targets on a phone', () => {
  test.use({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true });

  test('interactive controls are at least 44 pixels tall', async ({ page }) => {
    await page.goto('/');
    expect(await smallTargets(page)).toEqual([]);
    await uploadSample(page);
    expect(await smallTargets(page)).toEqual([]);
    await goToStep(page, 'Find sensitive data', 'What was found');
    await expect(page.getByRole('table', { name: 'Detected sensitive columns' })).toBeVisible();
    expect(await smallTargets(page)).toEqual([]);
    await goToStep(page, 'See the risk', 'Privacy risk');
    await goToStep(page, 'Choose protection', 'Choose how to protect each column');
    await expect(page.getByText('35202-*******-*')).toBeVisible();
    expect(await smallTargets(page)).toEqual([]);
    await page.goto('/decrypt');
    expect(await smallTargets(page)).toEqual([]);
  });
});
