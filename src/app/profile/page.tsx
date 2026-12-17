"use client";

import React, { useCallback, useEffect, useState } from "react";
import axios from "axios";
import {
  consumeSocialActionMessage,
  SOCIAL_UPDATED_EVENT,
  SOCIAL_UPDATED_STORAGE_KEY,
} from "../../lib/socialSync";

const RAW_BASE =
  process.env.NEXT_PUBLIC_API_BASE_URL || "https://social-media-backend-psi-nine.vercel.app";

const API_V1_URL = RAW_BASE.replace(/\/+$/, "").endsWith("/api/v1")
  ? RAW_BASE.replace(/\/+$/, "")
  : `${RAW_BASE.replace(/\/+$/, "")}/api/v1`;

interface ProfileUser {
  _id?: string;
  id?: string;
  userName?: string;
  username?: string;
  firstName?: string;
  lastName?: string;
  email?: string;
  profilePicture?: string | { secure_url?: string; url?: string };
  friends?: unknown[];
}

interface FriendItem {
  _id?: string;
  id?: string;
  userName?: string;
  username?: string;
  firstName?: string;
  lastName?: string;
  email?: string;
}

interface FriendRequestItem {
  _id?: string;
  id?: string;
  status?: string;
  sender?: FriendItem | string;
  receiver?: FriendItem | string;
}

interface ParsedProfileResponse {
  user: ProfileUser | null;
  friends: FriendItem[];
  friendRequests?: FriendRequestItem[];
}

function getToken(): string | null {
  if (typeof window === "undefined") return null;
  return localStorage.getItem("token");
}

function getAuthHeaders(): Record<string, string> {
  const token = getToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

function extractArrayCount(payload: unknown): number {
  if (Array.isArray(payload)) return payload.length;
  if (!payload || typeof payload !== "object") return 0;

  const obj = payload as Record<string, unknown>;
  for (const key of [
    "requests",
    "friendRequests",
    "friends",
    "notifications",
    "unreadCount",
    "count",
    "data",
    "items",
  ]) {
    const val = obj[key];
    if (Array.isArray(val)) return val.length;
    if (typeof val === "number") return val;
    if (val && typeof val === "object") {
      const nested = val as Record<string, unknown>;
      for (const nKey of [
        "requests",
        "friendRequests",
        "friends",
        "notifications",
        "unreadCount",
        "count",
        "data",
        "items",
      ]) {
        if (Array.isArray(nested[nKey])) return nested[nKey].length;
        if (typeof nested[nKey] === "number") return nested[nKey];
      }
    }
  }
  return 0;
}

function extractProfilePayload(payload: unknown): ParsedProfileResponse {
  if (!payload || typeof payload !== "object") {
    return { user: null, friends: [], friendRequests: undefined };
  }

  const root = payload as Record<string, unknown>;
  const dataContainer =
    root.data && typeof root.data === "object"
      ? (root.data as Record<string, unknown>)
      : root;

  const rawUser =
    dataContainer.user && typeof dataContainer.user === "object"
      ? (dataContainer.user as ProfileUser)
      : (dataContainer as ProfileUser);

  const friendsArray: FriendItem[] = Array.isArray(dataContainer.friends)
    ? (dataContainer.friends as FriendItem[])
    : Array.isArray(rawUser?.friends)
    ? (rawUser.friends as FriendItem[])
    : [];

  const requestsArray: FriendRequestItem[] | undefined = Array.isArray(
    dataContainer.friendRequests
  )
    ? (dataContainer.friendRequests as FriendRequestItem[])
    : undefined;

  return {
    user:
      rawUser &&
      (rawUser._id || rawUser.id || rawUser.email || rawUser.username)
        ? rawUser
        : null,
    friends: friendsArray,
    friendRequests: requestsArray,
  };
}

function getPersonLabel(person: unknown): { name: string; email?: string } {
  if (typeof person === "string") {
    return { name: `User (${person})` };
  }
  if (person && typeof person === "object") {
    const p = person as FriendItem;
    const combined = `${p.firstName || ""} ${p.lastName || ""}`.trim();
    return {
      name: p.userName || p.username || combined || p.email || "User",
      email: p.email,
    };
  }
  return { name: "User" };
}

export default function ProfilePage() {
  const [activeTab, setActiveTab] = useState<
    "profile" | "requests" | "friends" | "notifications"
  >("profile");
  const [profile, setProfile] = useState<ProfileUser | null>(null);
  const [friendsList, setFriendsList] = useState<FriendItem[]>([]);
  const [requestsList, setRequestsList] = useState<FriendRequestItem[]>([]);
  const [requestsCount, setRequestsCount] = useState<number>(0);
  const [notificationsCount, setNotificationsCount] = useState<number>(0);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string>("");
  const [statusBanner, setStatusBanner] = useState<string>("");
  const [lastSyncedAt, setLastSyncedAt] = useState<string>("");

  const syncAllData = useCallback(
    async (showSpinner = false, customNotice?: string) => {
      if (showSpinner) setLoading(true);
      setError("");

      const notice = customNotice || consumeSocialActionMessage();
      if (notice) {
        setStatusBanner(notice);
      }

      const headers = getAuthHeaders();
      try {
        const [profileRes, reqRes, notifRes] = await Promise.allSettled([
          axios.get(`${API_V1_URL}/user/get-profile`, { headers }),
          axios.get(`${API_V1_URL}/user/friend-request`, { headers }),
          axios.get(`${API_V1_URL}/notification/unread`, { headers }),
        ]);

        let parsedFromProfile: ParsedProfileResponse = {
          user: null,
          friends: [],
          friendRequests: undefined,
        };

        if (profileRes.status === "fulfilled") {
          parsedFromProfile = extractProfilePayload(profileRes.value.data);
          if (parsedFromProfile.user) {
            setProfile(parsedFromProfile.user);
          }
          setFriendsList(parsedFromProfile.friends);
        }

        if (reqRes.status === "fulfilled") {
          const reqData = reqRes.value.data;
          setRequestsCount(extractArrayCount(reqData));
          if (Array.isArray(reqData)) {
            setRequestsList(reqData as FriendRequestItem[]);
          } else if (reqData && typeof reqData === "object") {
            const obj = reqData as Record<string, unknown>;
            const arr =
              (Array.isArray(obj.requests) && obj.requests) ||
              (Array.isArray(obj.friendRequests) && obj.friendRequests) ||
              (Array.isArray(obj.data) && obj.data) ||
              parsedFromProfile.friendRequests ||
              [];
            setRequestsList(arr as FriendRequestItem[]);
          }
        } else if (Array.isArray(parsedFromProfile.friendRequests)) {
          setRequestsList(parsedFromProfile.friendRequests);
          setRequestsCount(parsedFromProfile.friendRequests.length);
        }

        if (notifRes.status === "fulfilled") {
          setNotificationsCount(extractArrayCount(notifRes.value.data));
        }

        setLastSyncedAt(new Date().toLocaleTimeString());
      } catch {
        setError("Failed to refresh profile state.");
      } finally {
        if (showSpinner) setLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    let active = true;

    const runInitial = async () => {
      await syncAllData(true);
      if (!active) return;
    };

    void runInitial();

    const onCustomUpdate = (event: Event) => {
      const detail = (event as CustomEvent<{ message?: string }>).detail;
      void syncAllData(false, detail?.message || "تم تحديث الحالة");
    };

    const onStorageChange = (e: StorageEvent) => {
      if (e.key === SOCIAL_UPDATED_STORAGE_KEY) {
        void syncAllData(false, "تم تحديث الحالة");
      }
    };

    const onVisibilityOrFocus = () => {
      if (document.visibilityState === "visible") {
        void syncAllData(false);
      }
    };

    window.addEventListener(SOCIAL_UPDATED_EVENT, onCustomUpdate);
    window.addEventListener("storage", onStorageChange);
    window.addEventListener("focus", onVisibilityOrFocus);
    document.addEventListener("visibilitychange", onVisibilityOrFocus);

    return () => {
      active = false;
      window.removeEventListener(SOCIAL_UPDATED_EVENT, onCustomUpdate);
      window.removeEventListener("storage", onStorageChange);
      window.removeEventListener("focus", onVisibilityOrFocus);
      document.removeEventListener("visibilitychange", onVisibilityOrFocus);
    };
  }, [syncAllData]);

  const displayName =
    profile?.userName ||
    profile?.username ||
    `${profile?.firstName || ""} ${profile?.lastName || ""}`.trim() ||
    (loading ? "Loading..." : "User");

  const displayEmail = profile?.email || "";

  return (
    <div className="min-h-screen bg-gray-50 p-6">
      <div className="max-w-4xl mx-auto space-y-5">
        {statusBanner && (
          <div className="p-3 rounded-lg bg-green-50 border border-green-200 text-green-800 text-sm flex items-center justify-between gap-2">
            <span>{statusBanner}</span>
            <button
              type="button"
              onClick={() => setStatusBanner("")}
              className="text-xs text-green-700 underline"
            >
              Dismiss
            </button>
          </div>
        )}

        {error && (
          <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm">
            {error}
          </div>
        )}

        <div className="bg-white p-3 rounded-xl border border-gray-200 flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => setActiveTab("profile")}
              className={`px-3.5 py-1.5 rounded-lg text-sm font-medium ${
                activeTab === "profile"
                  ? "bg-blue-600 text-white"
                  : "text-gray-700 hover:bg-gray-100"
              }`}
            >
              Profile
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab("requests");
                void syncAllData(false);
              }}
              className={`px-3.5 py-1.5 rounded-lg text-sm font-medium ${
                activeTab === "requests"
                  ? "bg-blue-600 text-white"
                  : "text-gray-700 hover:bg-gray-100"
              }`}
            >
              Requests ({requestsCount})
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab("friends");
                void syncAllData(false);
              }}
              className={`px-3.5 py-1.5 rounded-lg text-sm font-medium ${
                activeTab === "friends"
                  ? "bg-blue-600 text-white"
                  : "text-gray-700 hover:bg-gray-100"
              }`}
            >
              Friends ({friendsList.length})
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab("notifications");
                void syncAllData(false);
              }}
              className={`px-3.5 py-1.5 rounded-lg text-sm font-medium ${
                activeTab === "notifications"
                  ? "bg-blue-600 text-white"
                  : "text-gray-700 hover:bg-gray-100"
              }`}
            >
              Notifications ({notificationsCount})
            </button>
          </div>

          <div className="flex items-center gap-3">
            {lastSyncedAt && (
              <span className="text-xs text-gray-400">
                Updated: {lastSyncedAt}
              </span>
            )}
            <button
              type="button"
              onClick={() => void syncAllData(true)}
              disabled={loading}
              className="px-3 py-1.5 rounded-lg bg-gray-100 text-gray-800 text-xs font-medium hover:bg-gray-200 disabled:opacity-50"
            >
              {loading ? "Refreshing..." : "Refresh"}
            </button>
          </div>
        </div>

        <div className="bg-white p-6 rounded-xl border border-gray-200 space-y-4">
          <div className="flex items-center justify-between gap-4 flex-wrap">
            <div className="flex items-center gap-4">
              <div className="w-12 h-12 rounded-full bg-blue-100 text-blue-700 flex items-center justify-center font-bold">
                {displayName.charAt(0).toUpperCase()}
              </div>
              <div>
                <h1 className="text-lg font-bold text-gray-900">{displayName}</h1>
                {displayEmail && (
                  <p className="text-sm text-gray-500">{displayEmail}</p>
                )}
              </div>
            </div>

            <span className="text-xs px-3 py-1 rounded-full bg-blue-50 text-blue-700 font-medium">
              Friends: {friendsList.length} • Requests: {requestsCount} •
              Notifications: {notificationsCount}
            </span>
          </div>

          {activeTab === "friends" && (
            <div className="pt-4 border-t border-gray-100 space-y-2">
              <h2 className="text-sm font-semibold text-gray-800">
                Friends ({friendsList.length})
              </h2>
              {friendsList.length === 0 ? (
                <p className="text-sm text-gray-500">No friends yet.</p>
              ) : (
                <ul className="space-y-2">
                  {friendsList.map((friend, idx) => {
                    const info = getPersonLabel(friend);
                    return (
                      <li
                        key={friend._id || friend.id || `${info.name}-${idx}`}
                        className="p-3 rounded-lg bg-gray-50 border border-gray-200 flex items-center justify-between"
                      >
                        <span className="text-sm font-medium text-gray-800">
                          {info.name}
                        </span>
                        {info.email && (
                          <span className="text-xs text-gray-500">
                            {info.email}
                          </span>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          )}

          {activeTab === "requests" && (
            <div className="pt-4 border-t border-gray-100 space-y-2">
              <h2 className="text-sm font-semibold text-gray-800">
                Friend Requests ({requestsCount})
              </h2>
              {requestsList.length === 0 ? (
                <p className="text-sm text-gray-500">
                  No friend requests found.
                </p>
              ) : (
                <ul className="space-y-2">
                  {requestsList.map((req, idx) => {
                    const senderInfo = getPersonLabel(req.sender);
                    const receiverInfo = getPersonLabel(req.receiver);
                    return (
                      <li
                        key={req._id || req.id || `req-${idx}`}
                        className="p-3 rounded-lg bg-gray-50 border border-gray-200 flex items-center justify-between gap-2"
                      >
                        <span className="text-sm text-gray-800">
                          {senderInfo.name} → {receiverInfo.name}
                        </span>
                        <span className="text-xs px-2 py-0.5 rounded bg-gray-200 text-gray-700">
                          {req.status || "PENDING"}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          )}

          {activeTab === "notifications" && (
            <div className="pt-4 border-t border-gray-100">
              <p className="text-sm text-gray-600">
                Unread notifications count: {notificationsCount}
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}