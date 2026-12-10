import { test as base } from '@playwright/test';

export { expect } from '@playwright/test';
export type { Download, Page } from '@playwright/test';

export const LOCK_PROMPT_SKIPPED = 'privacyguard.lock-prompt-skipped';

export const test = base.extend<{ lockPrompt: 'skip' | 'show' }>({
  lockPrompt: ['skip', { option: true }],
  page: async ({ page, lockPrompt }, provide) => {
    if (lockPrompt === 'skip') {
      await page.addInitScript((key) => {
        try {
          window.sessionStorage.setItem(key, '1');
        } catch {
          return;
        }
      }, LOCK_PROMPT_SKIPPED);
    }
    await provide(page);
  },
});
