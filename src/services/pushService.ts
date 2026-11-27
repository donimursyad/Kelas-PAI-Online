import { auth } from '../lib/firebase';
import type { GradeLevel, NotificationScope, UserRole } from '../types/domain';

export interface WebPushStatus {
  supported: boolean;
  permission: NotificationPermission | 'unsupported';
  subscribed: boolean;
  endpoint?: string;
}

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export async function getPushServiceWorkerRegistration(): Promise<ServiceWorkerRegistration | null> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
    return null;
  }
  try {
    const existing = await navigator.serviceWorker.getRegistration('/');
    if (existing) return existing;
    if (import.meta.env.DEV) {
      return await navigator.serviceWorker.register('/sw-push.js', { scope: '/' });
    }
    return await navigator.serviceWorker.ready;
  } catch {
    return null;
  }
}

export async function getWebPushStatus(): Promise<WebPushStatus> {
  if (
    typeof window === 'undefined' ||
    !('Notification' in window) ||
    !('serviceWorker' in navigator) ||
    !('PushManager' in window)
  ) {
    return { supported: false, permission: 'unsupported', subscribed: false };
  }

  const permission = Notification.permission;
  const reg = await getPushServiceWorkerRegistration();
  if (!reg) {
    return { supported: true, permission, subscribed: false };
  }

  try {
    const sub = await reg.pushManager.getSubscription();
    return {
      supported: true,
      permission,
      subscribed: Boolean(sub),
      endpoint: sub?.endpoint,
    };
  } catch {
    return { supported: true, permission, subscribed: false };
  }
}

export async function subscribeToWebPush(params: {
  role: UserRole;
  teacherUid: string;
  studentId?: string;
  classId?: string;
  gradeLevel?: GradeLevel;
}): Promise<{ subscribed: boolean; endpoint: string }> {
  if (
    typeof window === 'undefined' ||
    !('Notification' in window) ||
    !('serviceWorker' in navigator) ||
    !('PushManager' in window)
  ) {
    throw new Error('Browser perangkat ini belum mendukung notifikasi push latar belakang.');
  }

  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('Silakan masuk dengan akun asli untuk mengaktifkan notifikasi perangkat.');
  }

  const permission =
    Notification.permission === 'granted'
      ? 'granted'
      : await Notification.requestPermission();
  if (permission !== 'granted') {
    throw new Error(
      'Izin notifikasi ditolak di browser. Aktifkan izin notifikasi pada pengaturan situs.'
    );
  }

  const reg = await getPushServiceWorkerRegistration();
  if (!reg) {
    throw new Error('Service Worker notifikasi tidak tersedia pada konteks browser ini.');
  }

  const vapidRes = await fetch('/api/push/vapid-public-key');
  const vapidJson = (await vapidRes.json().catch(() => ({}))) as {
    status?: string;
    data?: { publicKey?: string };
    message?: string;
  };
  if (!vapidRes.ok || vapidJson.status !== 'ok' || !vapidJson.data?.publicKey) {
    throw new Error(vapidJson.message || 'Kunci VAPID Web Push belum tersedia.');
  }

  let sub = await reg.pushManager.getSubscription();
  if (!sub) {
    const appServerKey = urlBase64ToUint8Array(vapidJson.data.publicKey);
    sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: appServerKey as unknown as BufferSource,
    });
  }

  const subJson = sub.toJSON() as {
    endpoint?: string;
    keys?: { p256dh?: string; auth?: string };
  };
  if (!subJson.endpoint || !subJson.keys?.p256dh || !subJson.keys?.auth) {
    throw new Error('Data langganan Web Push browser tidak lengkap.');
  }

  const idToken = await currentUser.getIdToken();
  const res = await fetch('/api/push/subscribe', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({
      subscription: subJson,
      role: params.role,
      teacherUid: params.teacherUid,
      studentId: params.studentId,
      classId: params.classId,
      gradeLevel: params.gradeLevel,
    }),
  });
  const body = (await res.json().catch(() => ({}))) as {
    status?: string;
    message?: string;
    data?: { subId?: string };
  };
  if (!res.ok || body.status !== 'ok') {
    throw new Error(body.message || 'Gagal mendaftarkan perangkat untuk notifikasi push.');
  }

  return { subscribed: true, endpoint: subJson.endpoint };
}

export async function unsubscribeFromWebPush(): Promise<void> {
  const reg = await getPushServiceWorkerRegistration();
  if (!reg) return;
  const sub = await reg.pushManager.getSubscription();
  if (!sub) return;

  const endpoint = sub.endpoint;
  try {
    await sub.unsubscribe();
  } catch {
    // Continue backend cleanup
  }

  const currentUser = auth.currentUser;
  if (!currentUser) return;
  try {
    const idToken = await currentUser.getIdToken();
    await fetch('/api/push/unsubscribe', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({ endpoint }),
    });
  } catch {
    // Non-fatal
  }
}

export async function sendTestWebPush(): Promise<number> {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('Masuk dengan akun asli terlebih dahulu untuk menguji notifikasi.');
  }
  const idToken = await currentUser.getIdToken();
  const res = await fetch('/api/push/test', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({}),
  });
  const body = (await res.json().catch(() => ({}))) as {
    status?: string;
    message?: string;
    data?: { sent?: number };
  };
  if (!res.ok || body.status !== 'ok') {
    throw new Error(body.message || 'Gagal mengirim notifikasi uji coba.');
  }
  return body.data?.sent ?? 0;
}

export async function dispatchWebPushNotification(params: {
  recipientScope: NotificationScope;
  recipientUid?: string;
  classId?: string;
  gradeLevel?: GradeLevel;
  includeTeacherUid?: string;
  title: string;
  body: string;
  url?: string;
  tag?: string;
}): Promise<void> {
  const currentUser = auth.currentUser;
  if (!currentUser) return;
  try {
    const idToken = await currentUser.getIdToken();
    await fetch('/api/push/dispatch', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify(params),
    });
  } catch {
    // Non-blocking: in-app notification already delivered
  }
}
