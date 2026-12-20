export function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = window.atob(base64);
  return Uint8Array.from([...raw].map((char) => char.charCodeAt(0)));
}

export async function enablePush(workspaceId) {
  if (!window.isSecureContext)
    throw new Error('Notifications require HTTPS. Open the app in a secure browser tab.');
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window))
    throw new Error(
      'This browser does not support push. Try Chrome or Edge; on iPhone, install the app to your Home Screen first.',
    );
  const permission = await Notification.requestPermission();
  if (permission !== 'granted')
    throw new Error(
      'Notifications were not allowed. Enable them in your browser’s site settings, then try again.',
    );
  const registration = await navigator.serviceWorker.register('/sw.js');
  await navigator.serviceWorker.ready;
  const response = await fetch('/api/push/public-key');
  if (!response.ok) throw new Error('The notification service is unavailable. Please try again.');
  const { publicKey } = await response.json();
  let subscription = await registration.pushManager.getSubscription();
  if (!subscription)
    subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(publicKey),
    });
  const saved = await fetch('/api/push/subscribe', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-workspace-id': workspaceId },
    body: JSON.stringify({ subscription: subscription.toJSON() }),
  });
  if (!saved.ok) throw new Error('Could not save your notification subscription. Please try again.');
  return subscription;
}

export async function disablePush(workspaceId) {
  if (!('serviceWorker' in navigator)) return;
  const registration = await navigator.serviceWorker.getRegistration();
  const subscription = await registration?.pushManager.getSubscription();
  if (subscription) {
    await fetch('/api/push/unsubscribe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-workspace-id': workspaceId },
      body: JSON.stringify({ endpoint: subscription.endpoint }),
    });
    await subscription.unsubscribe();
  }
}

export async function testPush(workspaceId) {
  const response = await fetch('/api/push/test', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-workspace-id': workspaceId },
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Could not send a test notification.');
  return data;
}
