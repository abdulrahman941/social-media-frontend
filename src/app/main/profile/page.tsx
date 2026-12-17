'use client';

import React, { useEffect, useState } from 'react';

interface UserSummary {
  _id: string;
  username: string;
  email?: string;
  avatar?: string;
}

interface UserProfile {
  _id: string;
  username: string;
  email?: string;
  avatar?: string;
  friends: UserSummary[];
  blockedUsers: UserSummary[];
}

interface FriendRequestItem {
  _id: string;
  sender?: UserSummary;
  createdAt?: string;
}

interface NotificationItem {
  _id: string;
  message: string;
  isRead: boolean;
  createdAt?: string;
}

type ActiveTab = 'profile' | 'requests' | 'friends' | 'notifications';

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
    if (isRecord(val)) {
      if (typeof val.secure_url === 'string' && val.secure_url.trim()) {
        return val.secure_url.trim();
      }
      if (typeof val.url === 'string' && val.url.trim()) {
        return val.url.trim();
      }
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

function extractAvatar(raw: unknown): string {
  if (!isRecord(raw)) return '';
  return getStringField(raw, ['profilePicture', 'avatar', 'image', 'picture', 'photo']);
}

function normalizeUser(raw: unknown): UserSummary {
  const wrapper: JsonRecord = isRecord(raw) ? raw : {};
  const dataObj = isRecord(wrapper.data) ? wrapper.data : null;
  const u: JsonRecord = isRecord(wrapper.user)
    ? wrapper.user
    : dataObj && isRecord(dataObj.user)
      ? dataObj.user
      : dataObj ?? wrapper;

  const rawId = u._id ?? u.id;
  const id =
    typeof rawId === 'string' || typeof rawId === 'number'
      ? String(rawId)
      : `${Date.now()}-${Math.random()}`;

  const username = getStringField(u, ['username', 'name', 'fullName']) || 'User';
  const email = getStringField(u, ['email']);
  const avatar = extractAvatar(u);

  return {
    _id: id,
    username,
    email,
    avatar,
  };
}

function normalizeUsersArray(rawList: unknown): UserSummary[] {
  if (!Array.isArray(rawList)) return [];
  return rawList.map((entry: unknown) => {
    if (isRecord(entry)) {
      return normalizeUser(entry.friend ?? entry.user ?? entry);
    }
    return normalizeUser(entry);
  });
}

function extractListFromResponse(raw: unknown, keys: string[]): unknown[] {
  if (Array.isArray(raw)) return raw;
  if (!isRecord(raw)) return [];

  for (const key of keys) {
    if (Array.isArray(raw[key])) return raw[key] as unknown[];
  }

  if (isRecord(raw.data)) {
    for (const key of keys) {
      if (Array.isArray(raw.data[key])) return raw.data[key] as unknown[];
    }
    if (Array.isArray(raw.data)) return raw.data;
  }

  if (Array.isArray(raw.data)) return raw.data;
  return [];
}

export default function SocialHubPage() {
  const baseUrl = (process.env.NEXT_PUBLIC_API_URL || '').replace(/\/$/, '');
  const apiBase = `${baseUrl}/api/v1`;

  const [activeTab, setActiveTab] = useState<ActiveTab>('profile');
  const [loading, setLoading] = useState<boolean>(true);

  const [profile, setProfile] = useState<UserProfile>({
    _id: '',
    username: 'User',
    email: '',
    avatar: '',
    friends: [],
    blockedUsers: [],
  });
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [avatarPreview, setAvatarPreview] = useState<string>('');
  const [uploadingAvatar, setUploadingAvatar] = useState<boolean>(false);

  const [requests, setRequests] = useState<FriendRequestItem[]>([]);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [searchResults, setSearchResults] = useState<UserSummary[]>([]);
  const [searching, setSearching] = useState<boolean>(false);

  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState<number>(0);

  useEffect(() => {
    let active = true;

    async function loadAll() {
      const [profileRes, reqRes, unreadRes, notifRes] = await Promise.all([
        fetch(`${apiBase}/user/get-profile`, {
          cache: 'no-store',
          headers: getAuthHeaders(),
        }).catch(() => null),
        fetch(`${apiBase}/user/friend-request`, {
          cache: 'no-store',
          headers: getAuthHeaders(),
        }).catch(() => null),
        fetch(`${apiBase}/notification/unread`, {
          cache: 'no-store',
          headers: getAuthHeaders(),
        }).catch(() => null),
        fetch(`${apiBase}/notification`, {
          cache: 'no-store',
          headers: getAuthHeaders(),
        }).catch(() => null),
      ]);

      if (!active) return;

      if (profileRes && profileRes.ok) {
        const pRaw: unknown = await profileRes.json().catch(() => null);
        const pRec: JsonRecord = isRecord(pRaw) ? pRaw : {};
        const pData = isRecord(pRec.data) ? pRec.data : null;
        const u: JsonRecord = isRecord(pRec.user)
          ? pRec.user
          : pData && isRecord(pData.user)
            ? pData.user
            : pData ?? pRec;

        const baseUser = normalizeUser(u);
        const rawFriends: unknown =
          u.friends ?? pRec.friends ?? (pData ? pData.friends : undefined) ?? [];
        const rawBlocked: unknown =
          u.blockedUsers ?? pRec.blockedUsers ?? (pData ? pData.blockedUsers : undefined) ?? [];

        setProfile({
          ...baseUser,
          friends: normalizeUsersArray(rawFriends),
          blockedUsers: normalizeUsersArray(rawBlocked),
        });
      }

      if (reqRes && reqRes.ok) {
        const rRaw: unknown = await reqRes.json().catch(() => null);
        const list = extractListFromResponse(rRaw, ['requests', 'friendRequests']);

        const normalizedRequests: FriendRequestItem[] = list.map((item: unknown) => {
          const rRec: JsonRecord = isRecord(item) ? item : {};
          const rawId = rRec._id ?? rRec.id;
          const id =
            typeof rawId === 'string' || typeof rawId === 'number'
              ? String(rawId)
              : `${Date.now()}-${Math.random()}`;
          const senderSource: unknown = rRec.sender ?? rRec.from ?? rRec.user ?? rRec;
          const createdAt = typeof rRec.createdAt === 'string' ? rRec.createdAt : '';

          return {
            _id: id,
            sender: normalizeUser(senderSource),
            createdAt,
          };
        });
        setRequests(normalizedRequests);
      }

      if (unreadRes && unreadRes.ok) {
        const unRaw: unknown = await unreadRes.json().catch(() => null);
        let count = 0;

        if (typeof unRaw === 'number') {
          count = unRaw;
        } else if (isRecord(unRaw)) {
          if (typeof unRaw.unreadCount === 'number') {
            count = unRaw.unreadCount;
          } else if (typeof unRaw.count === 'number') {
            count = unRaw.count;
          } else if (isRecord(unRaw.data) && typeof unRaw.data.unreadCount === 'number') {
            count = unRaw.data.unreadCount;
          }
        }
        setUnreadCount(count);
      }

      if (notifRes && notifRes.ok) {
        const nRaw: unknown = await notifRes.json().catch(() => null);
        const nList = extractListFromResponse(nRaw, ['notifications']);

        const normalizedNotifs: NotificationItem[] = nList.map((n: unknown) => {
          const nRec: JsonRecord = isRecord(n) ? n : {};
          const rawId = nRec._id ?? nRec.id;
          const id =
            typeof rawId === 'string' || typeof rawId === 'number'
              ? String(rawId)
              : `${Date.now()}-${Math.random()}`;
          const message = getStringField(nRec, ['message', 'title', 'body']) || 'Notification';
          const isRead = Boolean(nRec.isRead ?? nRec.read ?? false);
          const createdAt = typeof nRec.createdAt === 'string' ? nRec.createdAt : '';

          return {
            _id: id,
            message,
            isRead,
            createdAt,
          };
        });

        setNotifications(normalizedNotifs);
        if (normalizedNotifs.length > 0) {
          const calcUnread = normalizedNotifs.filter((x) => !x.isRead).length;
          setUnreadCount((prev) => (prev > 0 ? prev : calcUnread));
        }
      }

      setLoading(false);
    }

    loadAll();

    return () => {
      active = false;
    };
  }, [apiBase]);

  const handleAvatarChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] ?? null;
    if (!file) {
      setAvatarFile(null);
      setAvatarPreview('');
      return;
    }
    setAvatarFile(file);
    setAvatarPreview(URL.createObjectURL(file));
  };

  const handleUploadAvatar = async () => {
    if (!avatarFile) return;
    setUploadingAvatar(true);

    const formData = new FormData();
    formData.append('profilePicture', avatarFile);

    const res = await fetch(`${apiBase}/user/upload-picture`, {
      method: 'POST',
      headers: getAuthHeaders(),
      body: formData,
    });

    const data: unknown = await res.json().catch(() => ({}));
    const dataRec: JsonRecord = isRecord(data) ? data : {};
    const nestedUser: unknown = dataRec.user ?? dataRec.data ?? dataRec;
    const newAvatarUrl = extractAvatar(nestedUser) || extractAvatar(dataRec) || avatarPreview;

    setProfile((prev) => ({ ...prev, avatar: newAvatarUrl }));
    setAvatarFile(null);
    setAvatarPreview('');
    setUploadingAvatar(false);
  };

  const handleSearchUsers = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchQuery.trim();
    if (!q) return;

    setSearching(true);
    const res = await fetch(`${apiBase}/user/search?q=${encodeURIComponent(q)}`, {
      headers: getAuthHeaders(),
    }).catch(() => null);

    if (res && res.ok) {
      const raw: unknown = await res.json().catch(() => null);
      const list = extractListFromResponse(raw, ['users']);
      setSearchResults(normalizeUsersArray(list));
    }
    setSearching(false);
  };

  const handleSendFriendRequest = async (targetUserId: string) => {
    await fetch(`${apiBase}/user/friend-request/${targetUserId}`, {
      method: 'POST',
      headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    });
  };

  const handleAcceptRequest = async (reqItem: FriendRequestItem) => {
    await fetch(`${apiBase}/user/friend-request/${reqItem._id}/accept`, {
      method: 'PATCH',
      headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    });

    setRequests((prev) => prev.filter((r) => r._id !== reqItem._id));
    if (reqItem.sender) {
      const senderToAdd = reqItem.sender;
      setProfile((prev) => ({
        ...prev,
        friends: [...prev.friends, senderToAdd],
      }));
    }
  };

  const handleRejectRequest = async (requestId: string) => {
    await fetch(`${apiBase}/user/friend-request/${requestId}/reject`, {
      method: 'DELETE',
      headers: getAuthHeaders(),
    });

    setRequests((prev) => prev.filter((r) => r._id !== requestId));
  };

  const handleRemoveFriend = async (friendId: string) => {
    await fetch(`${apiBase}/user/friend/${friendId}`, {
      method: 'DELETE',
      headers: getAuthHeaders(),
    });

    setProfile((prev) => ({
      ...prev,
      friends: prev.friends.filter((f) => f._id !== friendId),
    }));
  };

  const handleBlockUser = async (targetUser: UserSummary) => {
    await fetch(`${apiBase}/user/block/${targetUser._id}`, {
      method: 'PATCH',
      headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    });

    setProfile((prev) => ({
      ...prev,
      friends: prev.friends.filter((f) => f._id !== targetUser._id),
      blockedUsers: prev.blockedUsers.some((b) => b._id === targetUser._id)
        ? prev.blockedUsers
        : [...prev.blockedUsers, targetUser],
    }));
  };

  const handleUnblockUser = async (targetUserId: string) => {
    await fetch(`${apiBase}/user/unblock/${targetUserId}`, {
      method: 'PATCH',
      headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    });

    setProfile((prev) => ({
      ...prev,
      blockedUsers: prev.blockedUsers.filter((b) => b._id !== targetUserId),
    }));
  };

  const handleMarkAsRead = async (notificationId: string) => {
    await fetch(`${apiBase}/notification/mark-as-read/${notificationId}`, {
      method: 'PATCH',
      headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    });

    setNotifications((prev) =>
      prev.map((n) => {
        if (n._id === notificationId && !n.isRead) {
          setUnreadCount((c) => Math.max(0, c - 1));
          return { ...n, isRead: true };
        }
        return n;
      })
    );
  };

  const handleDeleteNotification = async (notificationId: string) => {
    const target = notifications.find((n) => n._id === notificationId);

    await fetch(`${apiBase}/notification/delete/${notificationId}`, {
      method: 'DELETE',
      headers: getAuthHeaders(),
    });

    setNotifications((prev) => prev.filter((n) => n._id !== notificationId));
    if (target && !target.isRead) {
      setUnreadCount((c) => Math.max(0, c - 1));
    }
  };

  return (
    <main className="mx-auto w-full max-w-4xl px-3 py-4 sm:px-6 sm:py-6 space-y-5">
      <div className="flex flex-wrap gap-2 rounded-lg border border-gray-200 bg-white p-2 shadow-sm">
        <button
          type="button"
          onClick={() => setActiveTab('profile')}
          className={`flex-1 sm:flex-initial rounded-md px-3 py-2 text-xs sm:text-sm font-medium transition ${
            activeTab === 'profile'
              ? 'bg-blue-600 text-white'
              : 'text-gray-700 hover:bg-gray-100'
          }`}
        >
          Profile
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('requests')}
          className={`flex-1 sm:flex-initial rounded-md px-3 py-2 text-xs sm:text-sm font-medium transition ${
            activeTab === 'requests'
              ? 'bg-blue-600 text-white'
              : 'text-gray-700 hover:bg-gray-100'
          }`}
        >
          Requests ({requests.length})
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('friends')}
          className={`flex-1 sm:flex-initial rounded-md px-3 py-2 text-xs sm:text-sm font-medium transition ${
            activeTab === 'friends'
              ? 'bg-blue-600 text-white'
              : 'text-gray-700 hover:bg-gray-100'
          }`}
        >
          Friends ({profile.friends.length})
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('notifications')}
          className={`flex-1 sm:flex-initial rounded-md px-3 py-2 text-xs sm:text-sm font-medium transition ${
            activeTab === 'notifications'
              ? 'bg-blue-600 text-white'
              : 'text-gray-700 hover:bg-gray-100'
          }`}
        >
          Notifications ({unreadCount})
        </button>
      </div>

      {loading ? (
        <p className="text-sm text-gray-500">Loading...</p>
      ) : (
        <>
          {activeTab === 'profile' && (
            <section className="rounded-lg border border-gray-200 bg-white p-4 sm:p-6 shadow-sm space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center gap-4">
                {avatarPreview || profile.avatar ? (
                  <img
                    src={avatarPreview || profile.avatar}
                    alt={profile.username}
                    className="h-20 w-20 rounded-full object-cover border border-gray-200 shrink-0"
                  />
                ) : (
                  <div className="flex h-20 w-20 items-center justify-center rounded-full bg-blue-100 text-2xl font-bold text-blue-700 shrink-0">
                    {profile.username.charAt(0).toUpperCase()}
                  </div>
                )}

                <div className="min-w-0 space-y-1">
                  <h2 className="truncate text-lg sm:text-xl font-bold text-gray-900">
                    {profile.username}
                  </h2>
                  {profile.email && (
                    <p className="truncate text-xs sm:text-sm text-gray-500">{profile.email}</p>
                  )}
                </div>
              </div>

              <div className="border-t pt-4 flex flex-col sm:flex-row sm:items-center gap-3">
                <label className="cursor-pointer rounded border border-gray-300 px-4 py-2 text-xs sm:text-sm text-gray-700 hover:bg-gray-50 text-center w-full sm:w-auto">
                  Choose Profile Picture
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleAvatarChange}
                    className="hidden"
                  />
                </label>

                {avatarFile && (
                  <button
                    type="button"
                    disabled={uploadingAvatar}
                    onClick={handleUploadAvatar}
                    className="rounded bg-blue-600 px-4 py-2 text-xs sm:text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50 w-full sm:w-auto"
                  >
                    {uploadingAvatar ? 'Uploading...' : 'Save Picture'}
                  </button>
                )}
              </div>
            </section>
          )}

          {activeTab === 'requests' && (
            <section className="space-y-5">
              <div className="rounded-lg border border-gray-200 bg-white p-4 shadow-sm space-y-3">
                <h2 className="text-sm sm:text-base font-semibold text-gray-900">
                  Find Users & Send Request
                </h2>
                <form onSubmit={handleSearchUsers} className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search by username..."
                    className="flex-1 rounded border border-gray-300 px-3 py-2 text-xs sm:text-sm text-gray-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                  <button
                    type="submit"
                    disabled={searching}
                    className="rounded bg-blue-600 px-4 py-2 text-xs sm:text-sm font-medium text-white hover:bg-blue-700"
                  >
                    {searching ? 'Searching...' : 'Search'}
                  </button>
                </form>

                {searchResults.length > 0 && (
                  <div className="divide-y border-t pt-2">
                    {searchResults.map((u) => (
                      <div
                        key={u._id}
                        className="flex items-center justify-between gap-2 py-2.5 text-xs sm:text-sm"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          {u.avatar && (
                            <img
                              src={u.avatar}
                              alt={u.username}
                              className="h-8 w-8 rounded-full object-cover border border-gray-200 shrink-0"
                            />
                          )}
                          <span className="truncate font-medium text-gray-800">{u.username}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleSendFriendRequest(u._id)}
                          className="rounded bg-blue-600 px-3 py-1.5 text-xs text-white hover:bg-blue-700 shrink-0"
                        >
                          Add Friend
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="rounded-lg border border-gray-200 bg-white p-4 shadow-sm space-y-3">
                <h2 className="text-sm sm:text-base font-semibold text-gray-900">
                  Incoming Friend Requests
                </h2>

                {requests.length === 0 ? (
                  <p className="text-xs sm:text-sm text-gray-500">No pending requests.</p>
                ) : (
                  <div className="divide-y">
                    {requests.map((reqItem) => (
                      <div
                        key={reqItem._id}
                        className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 py-3"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          {reqItem.sender?.avatar && (
                            <img
                              src={reqItem.sender.avatar}
                              alt={reqItem.sender.username}
                              className="h-9 w-9 rounded-full object-cover border border-gray-200 shrink-0"
                            />
                          )}
                          <span className="truncate text-sm font-medium text-gray-800">
                            {reqItem.sender?.username || 'User'}
                          </span>
                        </div>

                        <div className="flex items-center gap-2 self-end sm:self-auto shrink-0">
                          <button
                            type="button"
                            onClick={() => handleAcceptRequest(reqItem)}
                            className="rounded bg-green-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-green-700"
                          >
                            Accept
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRejectRequest(reqItem._id)}
                            className="rounded bg-red-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-red-700"
                          >
                            Reject
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>
          )}

          {activeTab === 'friends' && (
            <section className="space-y-5">
              <div className="rounded-lg border border-gray-200 bg-white p-4 shadow-sm space-y-3">
                <h2 className="text-sm sm:text-base font-semibold text-gray-900">Friends</h2>

                {profile.friends.length === 0 ? (
                  <p className="text-xs sm:text-sm text-gray-500">No friends yet.</p>
                ) : (
                  <div className="divide-y">
                    {profile.friends.map((friend) => (
                      <div
                        key={friend._id}
                        className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 py-3"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          {friend.avatar && (
                            <img
                              src={friend.avatar}
                              alt={friend.username}
                              className="h-9 w-9 rounded-full object-cover border border-gray-200 shrink-0"
                            />
                          )}
                          <span className="truncate text-sm font-medium text-gray-800">
                            {friend.username}
                          </span>
                        </div>

                        <div className="flex items-center gap-2 self-end sm:self-auto shrink-0">
                          <button
                            type="button"
                            onClick={() => handleRemoveFriend(friend._id)}
                            className="rounded bg-gray-200 px-3 py-1.5 text-xs font-medium text-gray-800 hover:bg-gray-300"
                          >
                            Remove
                          </button>
                          <button
                            type="button"
                            onClick={() => handleBlockUser(friend)}
                            className="rounded bg-red-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-red-700"
                          >
                            Block
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {profile.blockedUsers.length > 0 && (
                <div className="rounded-lg border border-gray-200 bg-white p-4 shadow-sm space-y-3">
                  <h2 className="text-sm sm:text-base font-semibold text-gray-900">
                    Blocked Users
                  </h2>
                  <div className="divide-y">
                    {profile.blockedUsers.map((blocked) => (
                      <div
                        key={blocked._id}
                        className="flex items-center justify-between gap-3 py-2.5"
                      >
                        <span className="truncate text-sm text-gray-800">{blocked.username}</span>
                        <button
                          type="button"
                          onClick={() => handleUnblockUser(blocked._id)}
                          className="rounded bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700 shrink-0"
                        >
                          Unblock
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </section>
          )}

          {activeTab === 'notifications' && (
            <section className="rounded-lg border border-gray-200 bg-white p-4 shadow-sm space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm sm:text-base font-semibold text-gray-900">
                  Notifications
                </h2>
                <span className="text-xs text-gray-500">Unread: {unreadCount}</span>
              </div>

              {notifications.length === 0 ? (
                <p className="text-xs sm:text-sm text-gray-500">No notifications.</p>
              ) : (
                <div className="divide-y">
                  {notifications.map((notif) => (
                    <div
                      key={notif._id}
                      className={`flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 py-3 px-2 rounded ${
                        notif.isRead ? 'bg-white' : 'bg-blue-50/60'
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="break-words text-xs sm:text-sm text-gray-800">
                          {notif.message}
                        </p>
                        {notif.createdAt && (
                          <p className="text-[11px] text-gray-400">{notif.createdAt}</p>
                        )}
                      </div>

                      <div className="flex items-center gap-2 self-end sm:self-auto shrink-0">
                        {!notif.isRead && (
                          <button
                            type="button"
                            onClick={() => handleMarkAsRead(notif._id)}
                            className="rounded bg-blue-600 px-2.5 py-1 text-xs text-white hover:bg-blue-700"
                          >
                            Mark as read
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleDeleteNotification(notif._id)}
                          className="rounded bg-red-50 px-2.5 py-1 text-xs text-red-600 hover:bg-red-100"
                        >
                          Delete
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}
        </>
      )}
    </main>
  );
}