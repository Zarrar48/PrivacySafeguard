// Hosted builds share one server; the key history then lives in each browser.
export function isHosted(): boolean {
  return import.meta.env.VITE_HOSTED === 'true';
}
