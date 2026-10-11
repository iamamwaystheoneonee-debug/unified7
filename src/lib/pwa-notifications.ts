/**
 * PWA Service Worker Registration & Web Push Notification Dispatcher
 */

export async function registerSovereignServiceWorker(): Promise<boolean> {
  if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
    try {
      const reg = await navigator.serviceWorker.register('/sw.js');
      console.log('[PWA SW] Registered successfully with scope:', reg.scope);
      return true;
    } catch (err) {
      console.warn('[PWA SW] Service worker registration notice:', err);
      return false;
    }
  }
  return false;
}

export async function requestWebPushNotificationPermission(): Promise<NotificationPermission> {
  if (typeof window !== 'undefined' && 'Notification' in window) {
    return await Notification.requestPermission();
  }
  return 'denied';
}

export function sendLocalPushNotification(title: string, body: string): void {
  if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
    new Notification(title, {
      body,
      icon: '/favicon.ico'
    });
  }
}
