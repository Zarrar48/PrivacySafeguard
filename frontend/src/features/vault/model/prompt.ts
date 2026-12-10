const SKIPPED_KEY = 'privacyguard.lock-prompt-skipped';

// Session storage: a skip lasts for this visit, so the next visit asks again.
export function lockPromptSkipped(storage: Storage = sessionStorage): boolean {
  try {
    return storage.getItem(SKIPPED_KEY) === '1';
  } catch {
    return false;
  }
}

export function skipLockPrompt(storage: Storage = sessionStorage): boolean {
  try {
    storage.setItem(SKIPPED_KEY, '1');
    return true;
  } catch {
    return false;
  }
}
