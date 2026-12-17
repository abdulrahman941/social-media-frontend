'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  enableNotificationsAndGetToken,
  getSavedFcmToken,
  listenToForegroundNotifications,
} from '../../lib/firebase';

interface NotificationItem {
  _id: string;
  title?: string;
  message: string;
  isRead: boolean;
  createdAt?: string;
}

type JsonRecord = Record<string, unknown>;

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function getStringField(obj: JsonRecord, keys: string[]): string {
  for (const key of keys) {
    const val = obj[key];
    if (typeof val === 'string' && val.trim()) {
      return val.trim();
    }
  }
  return '';
}

function getAuthHeaders(extra?: Record<string, string>): Record<string, string> {
  const token =
    typeof window !== 'undefined'
      ? localStorage.getItem('token') || sessionStorage.getItem('token') || ''
      : '';

  return {
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(extra ?? {}),
  };
}

function extractNotificationsList(raw: unknown): NotificationItem[] {
  let list: unknown[] = [];

  if (Array.isArray(raw)) {
    list = raw;
  } else if (isRecord(raw)) {
    if (Array.isArray(raw.notifications)) {
      list = raw.notifications;
    } else if (isRecord(raw.data) && Array.isArray(raw.data.notifications)) {
      list = raw.data.notifications;
    } else if (Array.isArray(raw.data)) {
      list = raw.data;
    }
  }

  return list.map((item: unknown, index: number) => {
    const rec: JsonRecord = isRecord(item) ? item : {};
    const rawId = rec._id ?? rec.id;
    const id =
      typeof rawId === 'string' || typeof rawId === 'number'
        ? String(rawId)
        : `notif-${index}`;

    const title = getStringField(rec, ['title']) || undefined;
    const message =
      getStringField(rec, ['message', 'body', 'content', 'title']) || 'Notification';
    const isRead = Boolean(rec.isRead ?? rec.read ?? false);
    const createdAt = getStringField(rec, ['createdAt']);

    return {
      _id: id,
      title,
      message,
      isRead,
      createdAt,
    };
  });
}

function extractUnreadCount(raw: unknown): number | null {
  if (typeof raw === 'number') return raw;
  if (!isRecord(raw)) return null;

  if (typeof raw.unreadCount === 'number') return raw.unreadCount;
  if (typeof raw.count === 'number') return raw.count;
  if (isRecord(raw.data)) {
    if (typeof raw.data.unreadCount === 'number') return raw.data.unreadCount;
    if (typeof raw.data.count === 'number') return raw.data.count;
  }

  return null;
}

export default function NotificationPage() {
  const baseUrl = (process.env.NEXT_PUBLIC_API_URL || '').replace(/\/$/, '');
  const apiBase = `${baseUrl}/api/v1`;

  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState<number>(0);
  const [loading, setLoading] = useState<boolean>(true);
  const [statusMessage, setStatusMessage] = useState<string>('');

  const syncDeviceToken = useCallback(
    async (token: string) => {
      const cleanToken = token.trim();
      if (!cleanToken || !baseUrl) return;

      const res = await fetch(`${apiBase}/notification/device-token`, {
        method: 'POST',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ token: cleanToken }),
      }).catch(() => null);

      if (res && res.ok) {
        setStatusMessage('Device token registered.');
      }
    },
    [apiBase, baseUrl]
  );

  const removeDeviceToken = useCallback(async () => {
    const cleanToken = (getSavedFcmToken() || '').trim();
    if (!cleanToken || !baseUrl) return;

    const res = await fetch(`${apiBase}/notification/remove-token`, {
      method: 'DELETE',
      headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ token: cleanToken }),
    }).catch(() => null);

    if (res && res.ok) {
      localStorage.removeItem('fcm_device_token');
      setStatusMessage('Device token removed.');
    }
  }, [apiBase, baseUrl]);

  const loadNotificationsFromApi = useCallback(async () => {
    if (!baseUrl) {
      setLoading(false);
      return;
    }

    const [listRes, unreadRes] = await Promise.all([
      fetch(`${apiBase}/notification/`, {
        cache: 'no-store',
        headers: getAuthHeaders(),
      }).catch(() => null),
      fetch(`${apiBase}/notification/unread`, {
        cache: 'no-store',
        headers: getAuthHeaders(),
      }).catch(() => null),
    ]);

    let parsedList: NotificationItem[] = [];
    if (listRes && listRes.ok) {
      const listRaw: unknown = await listRes.json().catch(() => null);
      parsedList = extractNotificationsList(listRaw);
      setNotifications(parsedList);
    }

    let serverUnread: number | null = null;
    if (unreadRes && unreadRes.ok) {
      const unreadRaw: unknown = await unreadRes.json().catch(() => null);
      serverUnread = extractUnreadCount(unreadRaw);
    }

    if (serverUnread !== null) {
      setUnreadCount(serverUnread);
    } else {
      setUnreadCount(parsedList.filter((item) => !item.isRead).length);
    }

    setLoading(false);
  }, [apiBase, baseUrl]);

  useEffect(() => {
    let active = true;
    let unsubscribeForeground: (() => void) | undefined;

    const timerId = window.setTimeout(() => {
      if (active) {
        void loadNotificationsFromApi();
      }
    }, 0);

    void enableNotificationsAndGetToken().then(({ token }) => {
      if (!active || !token) return;
      void syncDeviceToken(token);
    });

    void listenToForegroundNotifications((incoming) => {
      if (!active) return;
      void loadNotificationsFromApi();
      setStatusMessage(incoming.title || 'New notification received.');
    }).then((unsub) => {
      if (!active) {
        unsub();
        return;
      }
      unsubscribeForeground = unsub;
    });

    return () => {
      active = false;
      window.clearTimeout(timerId);
      if (unsubscribeForeground) unsubscribeForeground();
    };
  }, [loadNotificationsFromApi, syncDeviceToken]);

  const handleMarkAsRead = async (notificationId: string) => {
    const res = await fetch(`${apiBase}/notification/mark-as-read/${notificationId}`, {
      method: 'PATCH',
      headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    }).catch(() => null);

    if (res && res.ok) {
      await loadNotificationsFromApi();
    }
  };

  const handleDeleteNotification = async (notificationId: string) => {
    const res = await fetch(`${apiBase}/notification/delete/${notificationId}`, {
      method: 'DELETE',
      headers: getAuthHeaders(),
    }).catch(() => null);

    if (res && res.ok) {
      await loadNotificationsFromApi();
    }
  };

  return (
    <main className="mx-auto w-full max-w-4xl px-3 py-5 sm:px-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl sm:text-2xl font-bold text-gray-900">Notifications</h1>
        <div className="flex items-center gap-2">
          <span className="rounded-full bg-blue-100 px-3 py-1 text-xs font-semibold text-blue-700">
            Unread: {unreadCount}
          </span>
          <button
            type="button"
            onClick={() => void removeDeviceToken()}
            className="rounded border border-gray-300 px-3 py-1 text-xs font-medium text-gray-700 hover:bg-gray-50"
          >
            Remove Token
          </button>
        </div>
      </div>

      {statusMessage && (
        <p className="rounded border border-blue-200 bg-blue-50 px-3 py-2 text-xs text-blue-900">
          {statusMessage}
        </p>
      )}

      <section className="rounded-lg border border-gray-200 bg-white p-4 sm:p-5 shadow-sm space-y-3">
        <h2 className="text-sm sm:text-base font-semibold text-gray-900">All Notifications</h2>

        {loading ? (
          <p className="text-sm text-gray-500">Loading notifications...</p>
        ) : notifications.length === 0 ? (
          <p className="text-sm text-gray-500">No notifications found.</p>
        ) : (
          <div className="divide-y">
            {notifications.map((item) => (
              <div
                key={item._id}
                className={`flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 rounded px-3 py-3 ${
                  item.isRead ? 'bg-white' : 'bg-blue-50/60'
                }`}
              >
                <div className="min-w-0 space-y-0.5">
                  {item.title && (
                    <p className="text-xs sm:text-sm font-semibold text-gray-900">
                      {item.title}
                    </p>
                  )}
                  <p className="break-words text-xs sm:text-sm text-gray-700">{item.message}</p>
                  {item.createdAt && (
                    <p className="text-[11px] text-gray-400">{item.createdAt}</p>
                  )}
                </div>

                <div className="flex items-center gap-2 self-end sm:self-auto shrink-0">
                  {!item.isRead && (
                    <button
                      type="button"
                      onClick={() => void handleMarkAsRead(item._id)}
                      className="rounded bg-blue-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-blue-700"
                    >
                      Mark as read
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void handleDeleteNotification(item._id)}
                    className="rounded bg-red-50 px-2.5 py-1 text-xs font-medium text-red-600 hover:bg-red-100"
                  >
                    Delete
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </main>
  );
}