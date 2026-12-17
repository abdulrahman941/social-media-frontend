'use client';

import { useEffect } from 'react';
import { enableNotificationsAndGetToken } from '../lib/firebase';

export default function FcmBackgroundSync() {
  useEffect(() => {
    let active = true;

    async function syncInBackground() {
      const { token } = await enableNotificationsAndGetToken();
      if (!active || !token) return;

      sessionStorage.setItem('fcmToken', token);
      window.dispatchEvent(new CustomEvent<string>('fcm:token-ready', { detail: token }));
    }

    void syncInBackground();

    return () => {
      active = false;
    };
  }, []);

  return null;
}