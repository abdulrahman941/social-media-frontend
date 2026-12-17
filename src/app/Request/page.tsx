"use client";

import React, { useCallback, useEffect, useState } from "react";
import axios from "axios";
import { notifySocialStateUpdated } from "../../lib/socialSync";

const RAW_BASE =
  process.env.NEXT_PUBLIC_API_BASE_URL || "https://social-media-backend-psi-nine.vercel.app";

const API_V1_URL = RAW_BASE.replace(/\/+$/, "").endsWith("/api/v1")
  ? RAW_BASE.replace(/\/+$/, "")
  : `${RAW_BASE.replace(/\/+$/, "")}/api/v1`;

interface UserProfileInfo {
  _id?: string;
  id?: string;
  userName?: string;
  username?: string;
  firstName?: string;
  lastName?: string;
  email?: string;
  profilePicture?:
    | string
    | {
        secure_url?: string;
        url?: string;
      };
}

interface SearchUserItem extends UserProfileInfo {
  isFriend?: boolean;
  isBlocked?: boolean;
  requestSent?: boolean;
  incomingRequestId?: string;
  hasIncomingRequest?: boolean;
}

interface FriendRequestRecord {
  _id?: string;
  id?: string;
  status?: string;
  direction?: "incoming" | "sent" | "outgoing";
  type?: string;
  createdAt?: string;
  sender?: UserProfileInfo;
  from?: UserProfileInfo;
  requester?: UserProfileInfo;
  senderId?: UserProfileInfo | string;
  receiver?: UserProfileInfo;
  to?: UserProfileInfo;
  recipient?: UserProfileInfo;
  receiverId?: UserProfileInfo | string;
  userId?: UserProfileInfo;
}

function getToken(): string | null {
  if (typeof window === "undefined") return null;
  return localStorage.getItem("token");
}

function getAuthHeaders(): Record<string, string> {
  const token = getToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

function getUserId(user?: UserProfileInfo | string | null): string {
  if (!user) return "";
  if (typeof user === "string") return user;
  return user._id || user.id || "";
}

function asUserObj(
  user?: UserProfileInfo | string | null
): UserProfileInfo | undefined {
  if (!user || typeof user === "string") return undefined;
  return user;
}

function getRequestId(req?: FriendRequestRecord | null): string {
  if (!req) return "";
  return req._id || req.id || "";
}

function getUserDisplayName(user?: UserProfileInfo | string | null): string {
  const obj = asUserObj(user);
  if (!obj) {
    return typeof user === "string" && user ? `User (${user})` : "Unknown User";
  }
  const combined = `${obj.firstName || ""} ${obj.lastName || ""}`.trim();
  return obj.userName || obj.username || combined || obj.email || "Unknown User";
}

function getAvatarUrl(
  profilePicture?: UserProfileInfo["profilePicture"]
): string | undefined {
  if (!profilePicture) return undefined;
  if (typeof profilePicture === "string") return profilePicture;
  return profilePicture.secure_url || profilePicture.url;
}

function getAxiosErrorMessage(err: unknown, fallback: string): string {
  if (axios.isAxiosError(err)) {
    const status = err.response?.status;
    const data = err.response?.data as { message?: string } | undefined;
    const msg = data?.message || err.message || fallback;
    return status ? `[${status}] ${msg}` : msg;
  }
  return fallback;
}

function extractUsers(payload: unknown): SearchUserItem[] {
  if (Array.isArray(payload)) return payload as SearchUserItem[];
  if (!payload || typeof payload !== "object") return [];

  const obj = payload as Record<string, unknown>;
  for (const key of ["users", "results", "data", "items"]) {
    const val = obj[key];
    if (Array.isArray(val)) return val as SearchUserItem[];
    if (val && typeof val === "object") {
      const nested = val as Record<string, unknown>;
      for (const nKey of ["users", "results", "data", "items"]) {
        if (Array.isArray(nested[nKey])) {
          return nested[nKey] as SearchUserItem[];
        }
      }
    }
  }
  return [];
}

function extractAllRequests(payload: unknown): FriendRequestRecord[] {
  const collected: FriendRequestRecord[] = [];
  const seen = new Set<string>();

  const addItem = (item: FriendRequestRecord) => {
    const id = getRequestId(item);
    const key = id || JSON.stringify(item);
    if (!seen.has(key)) {
      seen.add(key);
      collected.push(item);
    }
  };

  const walk = (node: unknown) => {
    if (!node) return;
    if (Array.isArray(node)) {
      for (const entry of node) {
        if (entry && typeof entry === "object") {
          const rec = entry as FriendRequestRecord;
          if (
            rec._id ||
            rec.id ||
            rec.sender ||
            rec.from ||
            rec.requester ||
            rec.senderId ||
            rec.receiver ||
            rec.to ||
            rec.recipient ||
            rec.receiverId
          ) {
            addItem(rec);
          } else {
            walk(entry);
          }
        }
      }
      return;
    }

    if (typeof node === "object") {
      for (const value of Object.values(node as Record<string, unknown>)) {
        if (Array.isArray(value) || (value && typeof value === "object")) {
          walk(value);
        }
      }
    }
  };

  walk(payload);
  return collected;
}

function isSentRequest(req: FriendRequestRecord): boolean {
  const dir = (req.direction || req.type || "").toLowerCase();
  if (dir.includes("sent") || dir.includes("outgoing")) return true;
  if (dir.includes("incoming") || dir.includes("received")) return false;
  return false;
}

export default function RequestPage() {
  const [allRequests, setAllRequests] = useState<FriendRequestRecord[]>([]);
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [searchResults, setSearchResults] = useState<SearchUserItem[]>([]);

  const [requestsLoading, setRequestsLoading] = useState<boolean>(true);
  const [searchLoading, setSearchLoading] = useState<boolean>(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const [error, setError] = useState<string>("");
  const [statusMessage, setStatusMessage] = useState<string>("");

  const fetchRequests = useCallback(async () => {
    setRequestsLoading(true);
    setError("");
    try {
      const response = await axios.get(`${API_V1_URL}/user/friend-request`, {
        headers: getAuthHeaders(),
      });
      setAllRequests(extractAllRequests(response.data));
    } catch (err: unknown) {
      setError(getAxiosErrorMessage(err, "Failed to load friend requests."));
    } finally {
      setRequestsLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;

    const loadInitial = async () => {
      try {
        const response = await axios.get(`${API_V1_URL}/user/friend-request`, {
          headers: getAuthHeaders(),
        });
        if (!active) return;
        setAllRequests(extractAllRequests(response.data));
      } catch (err: unknown) {
        if (!active) return;
        setError(getAxiosErrorMessage(err, "Failed to load friend requests."));
      } finally {
        if (active) {
          setRequestsLoading(false);
        }
      }
    };

    void loadInitial();

    return () => {
      active = false;
    };
  }, []);

  const runSearchRequest = useCallback(async (trimmed: string) => {
    const response = await axios.get(`${API_V1_URL}/user/search`, {
      params: {
        search: trimmed,
        q: trimmed,
        username: trimmed,
      },
      headers: getAuthHeaders(),
    });
    return extractUsers(response.data);
  }, []);

  useEffect(() => {
    let active = true;
    const trimmed = searchQuery.trim();

    const timer = setTimeout(() => {
      const run = async () => {
        if (!trimmed) {
          if (active) {
            setSearchResults([]);
            setSearchLoading(false);
          }
          return;
        }

        if (active) {
          setSearchLoading(true);
          setError("");
        }

        try {
          const list = await runSearchRequest(trimmed);
          if (!active) return;
          setSearchResults(list);
        } catch (err: unknown) {
          if (!active) return;
          setError(getAxiosErrorMessage(err, "Failed to search users."));
        } finally {
          if (active) {
            setSearchLoading(false);
          }
        }
      };

      void run();
    }, 350);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [searchQuery, runSearchRequest]);

  async function handleSearchSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const trimmed = searchQuery.trim();
    if (!trimmed) {
      setSearchResults([]);
      return;
    }

    setSearchLoading(true);
    setError("");
    setStatusMessage("");

    try {
      const list = await runSearchRequest(trimmed);
      setSearchResults(list);
    } catch (err: unknown) {
      setError(getAxiosErrorMessage(err, "Failed to search users."));
    } finally {
      setSearchLoading(false);
    }
  }

  async function handleSendRequest(userId: string) {
    if (!userId) return;
    setBusyKey(`send:${userId}`);
    setError("");
    setStatusMessage("");

    try {
      await axios.post(
        `${API_V1_URL}/user/friend-request/${userId}`,
        {},
        { headers: getAuthHeaders() }
      );
      setSearchResults((prev) =>
        prev.map((u) =>
          getUserId(u) === userId ? { ...u, requestSent: true } : u
        )
      );
      setStatusMessage("Friend request sent.");
      notifySocialStateUpdated();
      void fetchRequests();
    } catch (err: unknown) {
      if (axios.isAxiosError(err) && err.response?.status === 409) {
        setSearchResults((prev) =>
          prev.map((u) =>
            getUserId(u) === userId ? { ...u, requestSent: true } : u
          )
        );
        setStatusMessage("Friend request already exists for this user.");
        notifySocialStateUpdated();
      } else {
        setError(getAxiosErrorMessage(err, "Failed to send friend request."));
      }
    } finally {
      setBusyKey(null);
    }
  }

  async function handleRespondRequest(
    requestId: string,
    action: "accept" | "reject",
    otherUserId?: string
  ) {
    if (!requestId) return;
    setBusyKey(`${action}:${requestId}`);
    setError("");
    setStatusMessage("");

    try {
      const headers = getAuthHeaders();
      const endpoint = `${API_V1_URL}/user/friend-request/${requestId}/${action}`;

      if (action === "accept") {
        await axios.patch(endpoint, {}, { headers });
      } else {
        await axios.delete(endpoint, { headers });
      }

      setAllRequests((prev) =>
        prev.filter((item) => getRequestId(item) !== requestId)
      );

      if (otherUserId) {
        setSearchResults((prev) =>
          prev.map((u) => {
            if (getUserId(u) !== otherUserId) return u;
            return action === "accept"
              ? {
                  ...u,
                  isFriend: true,
                  hasIncomingRequest: false,
                  incomingRequestId: undefined,
                }
              : {
                  ...u,
                  hasIncomingRequest: false,
                  incomingRequestId: undefined,
                  requestSent: false,
                };
          })
        );
      }

      setStatusMessage(
        action === "accept"
          ? "Friend request accepted."
          : "Friend request rejected / cancelled."
      );
      notifySocialStateUpdated();
    } catch (err: unknown) {
      setError(getAxiosErrorMessage(err, `Failed to ${action} friend request.`));
    } finally {
      setBusyKey(null);
    }
  }

  async function handleBlockUser(userId: string) {
    if (!userId) return;
    setBusyKey(`block:${userId}`);
    setError("");
    setStatusMessage("");

    try {
      await axios.patch(
        `${API_V1_URL}/user/block/${userId}`,
        {},
        { headers: getAuthHeaders() }
      );
      setSearchResults((prev) =>
        prev.map((u) =>
          getUserId(u) === userId
            ? {
                ...u,
                isBlocked: true,
                isFriend: false,
                requestSent: false,
                hasIncomingRequest: false,
              }
            : u
        )
      );
      setStatusMessage("User blocked.");
      notifySocialStateUpdated();
    } catch (err: unknown) {
      setError(getAxiosErrorMessage(err, "Failed to block user."));
    } finally {
      setBusyKey(null);
    }
  }

  async function handleUnblockUser(userId: string) {
    if (!userId) return;
    setBusyKey(`unblock:${userId}`);
    setError("");
    setStatusMessage("");

    try {
      await axios.patch(
        `${API_V1_URL}/user/unblock/${userId}`,
        {},
        { headers: getAuthHeaders() }
      );
      setSearchResults((prev) =>
        prev.map((u) =>
          getUserId(u) === userId ? { ...u, isBlocked: false } : u
        )
      );
      setStatusMessage("User unblocked.");
      notifySocialStateUpdated();
    } catch (err: unknown) {
      setError(getAxiosErrorMessage(err, "Failed to unblock user."));
    } finally {
      setBusyKey(null);
    }
  }

  const incomingRequests = allRequests.filter((r) => !isSentRequest(r));

  function findIncomingRequestForUser(
    userId: string
  ): FriendRequestRecord | undefined {
    return incomingRequests.find((item) => {
      const sender =
        item.sender || item.from || item.requester || item.senderId || item.userId;
      return getUserId(sender) === userId;
    });
  }

  return (
    <div className="min-h-screen bg-gray-50 p-6">
      <div className="max-w-3xl mx-auto space-y-8">
        <p className="text-xs text-gray-400">API Base: {API_V1_URL}</p>

        {statusMessage && (
          <div className="p-3 rounded-lg bg-green-50 border border-green-200 text-green-700 text-sm">
            {statusMessage}
          </div>
        )}

        {error && (
          <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm">
            {error}
          </div>
        )}

        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h1 className="text-xl font-bold text-gray-800">
              All Friend Requests ({allRequests.length})
            </h1>
            <button
              type="button"
              onClick={() => void fetchRequests()}
              disabled={requestsLoading}
              className="px-3 py-1.5 rounded-lg bg-gray-200 text-gray-800 text-sm hover:bg-gray-300 disabled:opacity-50"
            >
              {requestsLoading ? "Loading..." : "Refresh"}
            </button>
          </div>

          {requestsLoading ? (
            <div className="bg-white p-6 rounded-xl border border-gray-200 text-gray-500 text-sm">
              Loading friend requests...
            </div>
          ) : allRequests.length === 0 ? (
            <div className="bg-white p-6 rounded-xl border border-gray-200 text-gray-500 text-sm">
              No friend requests returned by GET /api/v1/user/friend-request.
            </div>
          ) : (
            <div className="space-y-3">
              {allRequests.map((req, index) => {
                const reqId = getRequestId(req);
                const sent = isSentRequest(req);
                const targetUser = sent
                  ? req.receiver ||
                    req.to ||
                    req.recipient ||
                    req.receiverId ||
                    req.userId
                  : req.sender ||
                    req.from ||
                    req.requester ||
                    req.senderId ||
                    req.userId;
                const otherUserId = getUserId(targetUser);
                const fullName = getUserDisplayName(targetUser);
                const avatarUrl = getAvatarUrl(asUserObj(targetUser)?.profilePicture);

                const isAcceptBusy = busyKey === `accept:${reqId}`;
                const isRejectBusy = busyKey === `reject:${reqId}`;
                const isBlockBusy = busyKey === `block:${otherUserId}`;
                const isAnyBusy = isAcceptBusy || isRejectBusy || isBlockBusy;

                return (
                  <div
                    key={reqId || `${fullName}-${index}`}
                    className="bg-white p-4 rounded-xl shadow-sm border border-gray-200 flex items-center justify-between gap-4"
                  >
                    <div className="flex items-center gap-4">
                      {avatarUrl ? (
                        <img
                          src={avatarUrl}
                          alt={fullName}
                          className="w-12 h-12 rounded-full object-cover border border-gray-200"
                        />
                      ) : (
                        <div className="w-12 h-12 rounded-full bg-blue-600 text-white flex items-center justify-center font-semibold">
                          {fullName.charAt(0).toUpperCase()}
                        </div>
                      )}

                      <div>
                        <div className="flex items-center gap-2">
                          <h2 className="text-base font-semibold text-gray-800">
                            {fullName}
                          </h2>
                          <span className="text-xs px-2 py-0.5 rounded bg-gray-100 text-gray-600">
                            {sent ? "Sent" : "Incoming"}
                            {req.status ? ` • ${req.status}` : ""}
                          </span>
                        </div>
                        {asUserObj(targetUser)?.email && (
                          <p className="text-sm text-gray-500">
                            {asUserObj(targetUser)?.email}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 flex-wrap">
                      {!sent && (
                        <button
                          type="button"
                          disabled={isAnyBusy || !reqId}
                          onClick={() =>
                            void handleRespondRequest(reqId, "accept", otherUserId)
                          }
                          className="px-3 py-1.5 rounded-lg bg-green-600 text-white text-sm font-medium hover:bg-green-700 disabled:opacity-50"
                        >
                          {isAcceptBusy ? "..." : "Accept"}
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={isAnyBusy || !reqId}
                        onClick={() =>
                          void handleRespondRequest(reqId, "reject", otherUserId)
                        }
                        className="px-3 py-1.5 rounded-lg bg-gray-200 text-gray-700 text-sm font-medium hover:bg-gray-300 disabled:opacity-50"
                      >
                        {isRejectBusy ? "..." : sent ? "Cancel" : "Reject"}
                      </button>
                      {otherUserId && (
                        <button
                          type="button"
                          disabled={isAnyBusy}
                          onClick={() => void handleBlockUser(otherUserId)}
                          className="px-3 py-1.5 rounded-lg bg-red-600 text-white text-sm font-medium hover:bg-red-700 disabled:opacity-50"
                        >
                          {isBlockBusy ? "..." : "Block"}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <section className="space-y-4 pt-6 border-t border-gray-200">
          <h2 className="text-lg font-bold text-gray-800">Search Users</h2>

          <form onSubmit={handleSearchSubmit} className="flex gap-2">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by username or email..."
              className="flex-1 px-4 py-2 rounded-lg border border-gray-300 bg-white text-gray-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            <button
              type="submit"
              disabled={searchLoading}
              className="px-4 py-2 rounded-lg bg-blue-600 text-white text-sm font-medium hover:bg-blue-700 disabled:opacity-50"
            >
              {searchLoading ? "..." : "Search"}
            </button>
          </form>

          {searchLoading ? (
            <div className="bg-white p-6 rounded-xl border border-gray-200 text-gray-500 text-sm">
              Searching...
            </div>
          ) : searchQuery.trim() && searchResults.length === 0 ? (
            <div className="bg-white p-6 rounded-xl border border-gray-200 text-gray-500 text-sm">
              No matching users found.
            </div>
          ) : (
            <div className="space-y-3">
              {searchResults.map((user, index) => {
                const userId = getUserId(user);
                const fullName = getUserDisplayName(user);
                const avatarUrl = getAvatarUrl(user.profilePicture);

                const matchedReq = userId
                  ? findIncomingRequestForUser(userId)
                  : undefined;
                const incomingReqId =
                  getRequestId(matchedReq) || user.incomingRequestId || "";
                const hasIncoming = Boolean(
                  incomingReqId || user.hasIncomingRequest
                );

                const isSendBusy = busyKey === `send:${userId}`;
                const isAcceptBusy = busyKey === `accept:${incomingReqId}`;
                const isRejectBusy = busyKey === `reject:${incomingReqId}`;
                const isBlockBusy = busyKey === `block:${userId}`;
                const isUnblockBusy = busyKey === `unblock:${userId}`;
                const isAnyBusy =
                  isSendBusy ||
                  isAcceptBusy ||
                  isRejectBusy ||
                  isBlockBusy ||
                  isUnblockBusy;

                return (
                  <div
                    key={userId || `${fullName}-${index}`}
                    className="bg-white p-4 rounded-xl shadow-sm border border-gray-200 flex items-center justify-between gap-4"
                  >
                    <div className="flex items-center gap-4">
                      {avatarUrl ? (
                        <img
                          src={avatarUrl}
                          alt={fullName}
                          className="w-12 h-12 rounded-full object-cover border border-gray-200"
                        />
                      ) : (
                        <div className="w-12 h-12 rounded-full bg-blue-600 text-white flex items-center justify-center font-semibold">
                          {fullName.charAt(0).toUpperCase()}
                        </div>
                      )}

                      <div>
                        <h3 className="text-base font-semibold text-gray-800">
                          {fullName}
                        </h3>
                        {user.email && (
                          <p className="text-sm text-gray-500">{user.email}</p>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 flex-wrap">
                      {!user.isBlocked && user.isFriend && (
                        <span className="px-3 py-1.5 rounded-lg bg-gray-100 text-gray-700 text-sm">
                          Friend
                        </span>
                      )}

                      {!user.isBlocked &&
                        !user.isFriend &&
                        hasIncoming &&
                        incomingReqId && (
                          <>
                            <button
                              type="button"
                              disabled={isAnyBusy}
                              onClick={() =>
                                void handleRespondRequest(
                                  incomingReqId,
                                  "accept",
                                  userId
                                )
                              }
                              className="px-3 py-1.5 rounded-lg bg-green-600 text-white text-sm font-medium hover:bg-green-700 disabled:opacity-50"
                            >
                              {isAcceptBusy ? "..." : "Accept"}
                            </button>
                            <button
                              type="button"
                              disabled={isAnyBusy}
                              onClick={() =>
                                void handleRespondRequest(
                                  incomingReqId,
                                  "reject",
                                  userId
                                )
                              }
                              className="px-3 py-1.5 rounded-lg bg-gray-200 text-gray-700 text-sm font-medium hover:bg-gray-300 disabled:opacity-50"
                            >
                              {isRejectBusy ? "..." : "Reject"}
                            </button>
                          </>
                        )}

                      {!user.isBlocked && !user.isFriend && !hasIncoming && (
                        <button
                          type="button"
                          disabled={
                            isAnyBusy || Boolean(user.requestSent) || !userId
                          }
                          onClick={() => void handleSendRequest(userId)}
                          className="px-3 py-1.5 rounded-lg bg-blue-600 text-white text-sm font-medium hover:bg-blue-700 disabled:opacity-50"
                        >
                          {user.requestSent
                            ? "Already Sent"
                            : isSendBusy
                            ? "..."
                            : "Add Friend"}
                        </button>
                      )}

                      {!user.isBlocked ? (
                        <button
                          type="button"
                          disabled={isAnyBusy || !userId}
                          onClick={() => void handleBlockUser(userId)}
                          className="px-3 py-1.5 rounded-lg bg-red-600 text-white text-sm font-medium hover:bg-red-700 disabled:opacity-50"
                        >
                          {isBlockBusy ? "..." : "Block"}
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={isAnyBusy || !userId}
                          onClick={() => void handleUnblockUser(userId)}
                          className="px-3 py-1.5 rounded-lg bg-gray-700 text-white text-sm font-medium hover:bg-gray-800 disabled:opacity-50"
                        >
                          {isUnblockBusy ? "..." : "Unblock"}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}