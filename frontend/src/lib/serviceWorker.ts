// Production only: a worker on the dev server would outlive it on this port.
export function registerServiceWorker(production = import.meta.env.PROD): boolean {
  if (!production || !('serviceWorker' in navigator) || !window.isSecureContext) return false;
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => undefined);
  });
  return true;
}
