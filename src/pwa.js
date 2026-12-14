// Đăng ký service worker: chỉ ở bản production trên web, KHÔNG đăng ký trong Capacitor (app native).
// Tự cập nhật: mỗi lần mở app / quay lại app lúc có mạng thì hỏi trình duyệt có sw.js mới không.
// SW mới tự skipWaiting + clients.claim nên người dùng không phải làm gì; dữ liệu localStorage/IndexedDB giữ nguyên.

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
      // Đường dẫn tương đối so với trang => đúng cả ở thư mục con.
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
      console.warn('Không đăng ký được service worker', err);
    }
  };
  if (document.readyState === 'complete') register();
  else window.addEventListener('load', register, { once: true });
}

registerServiceWorker();
