// Register the service worker: production web build only, NOT inside Capacitor (native app).
// Self-updating: every time the app is opened / returned to while online, ask the browser for a new sw.js.
// The new SW calls skipWaiting + clients.claim itself so the user does nothing; localStorage/IndexedDB data is kept.

export function isCapacitorNative() {
  const cap = typeof window !== 'undefined' ? window.Capacitor : undefined;
  if (cap && typeof cap.isNativePlatform === 'function' && cap.isNativePlatform()) return true;
  const proto = typeof location !== 'undefined' ? location.protocol : '';
  return proto === 'capacitor:' || proto === 'ionic:' || proto === 'file:';
}

export function shouldRegister({ prod = import.meta.env.PROD } = {}) {
  return Boolean(prod) && typeof navigator !== 'undefined' && 'serviceWorker' in navigator && !isCapacitorNative();
}

export function registerServiceWorker() {
  if (!shouldRegister()) return;
  const register = async () => {
    try {
      // Path relative to the page => also correct in a sub-folder.
      const reg = await navigator.serviceWorker.register('./sw.js', { scope: './' });
      const check = () => {
        if (navigator.onLine) reg.update().catch(() => {});
      };
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') check();
      });
      window.addEventListener('online', check);
      check();
    } catch (err) {
      console.warn('Could not register the service worker', err);
    }
  };
  if (document.readyState === 'complete') register();
  else window.addEventListener('load', register, { once: true });
}

registerServiceWorker();
