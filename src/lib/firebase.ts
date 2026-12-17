'use client';

import { getApp, getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import {
  getMessaging,
  getToken,
  isSupported,
  onMessage,
  type Messaging,
} from 'firebase/messaging';

export interface IncomingNotification {
  id: string;
  title: string;
  body: string;
  createdAt: string;
  isRead: boolean;
}

type JsonRecord = Record<string, unknown>;

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

const LOCAL_TOKEN_KEY = 'fcm_device_token';

function getFirebaseConfig() {
  return {
    apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY || '',
    authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN || '',
    projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || '',
    storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET || '',
    messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID ||'',
    appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID || '',
  };
}

export function getFirebaseApp(): FirebaseApp {
  return getApps().length > 0 ? getApp() : initializeApp(getFirebaseConfig());
}

export async function getMessagingInstance(): Promise<Messaging | null> {
  if (typeof window === 'undefined') return null;
  const supported = await isSupported().catch(() => false);
  if (!supported) return null;
  return getMessaging(getFirebaseApp());
}

export async function enableNotificationsAndGetToken(): Promise<{
  token: string | null;
  permission: NotificationPermission | 'unsupported';
}> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return { token: null, permission: 'unsupported' };
  }

  const currentPermission = Notification.permission;
  const permission =
    currentPermission === 'default'
      ? await Notification.requestPermission().catch(() => 'denied' as NotificationPermission)
      : currentPermission;

  if (permission !== 'granted') {
    return { token: null, permission };
  }

  const messaging = await getMessagingInstance();
  if (!messaging) {
    return { token: null, permission: 'unsupported' };
  }

  let swRegistration: ServiceWorkerRegistration | undefined;
  if ('serviceWorker' in navigator) {
    swRegistration =
      (await navigator.serviceWorker.register('/firebase-messaging-sw.js').catch(() => undefined)) ??
      undefined;
  }

  const vapidKey = process.env.NEXT_PUBLIC_FIREBASE_VAPID_KEY || '';
  const token = await getToken(messaging, {
    vapidKey: vapidKey || undefined,
    serviceWorkerRegistration: swRegistration,
  }).catch(() => null);

  if (token) {
    localStorage.setItem(LOCAL_TOKEN_KEY, token);
  }

  return { token, permission };
}

export function getSavedFcmToken(): string {
  if (typeof window === 'undefined') return '';
  return localStorage.getItem(LOCAL_TOKEN_KEY) || '';
}

export async function listenToForegroundNotifications(
  onReceive: (item: IncomingNotification) => void
): Promise<() => void> {
  const messaging = await getMessagingInstance();
  if (!messaging) return () => undefined;

  const unsubscribe = onMessage(messaging, (payload) => {
    const dataRec: JsonRecord = isRecord(payload.data) ? payload.data : {};
    const title =
      payload.notification?.title ||
      (typeof dataRec.title === 'string' && dataRec.title.trim()
        ? dataRec.title.trim()
        : '') ||
      'New Notification';

    const body =
      payload.notification?.body ||
      (typeof dataRec.body === 'string' && dataRec.body.trim()
        ? dataRec.body.trim()
        : '') ||
      '';

    const item: IncomingNotification = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      title,
      body,
      createdAt: new Date().toLocaleTimeString(),
      isRead: false,
    };

    onReceive(item);

    if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
      new Notification(title, {
        body,
        icon: '/favicon.ico',
      });
    }
  });

  return unsubscribe;
}

export function triggerLocalTestNotification(title = 'Test Notification', body = 'Frontend Firebase notification is working!'): IncomingNotification | null {
  if (typeof window === 'undefined' || !('Notification' in window)) return null;
  if (Notification.permission !== 'granted') return null;

  new Notification(title, {
    body,
    icon: '/favicon.ico',
  });

  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    title,
    body,
    createdAt: new Date().toLocaleTimeString(),
    isRead: false,
  };
}