const BASE_URL = "https://social-media-backend-psi-nine.vercel.app"; // غيّرها حسب قيمة base_url / baseurl لديك

export interface ApiMessageResponse {
  message?: string;
  success?: boolean;
}

export interface FriendRequestItem {
  _id?: string;
  id?: string;
  status?: "pending" | "accepted" | "rejected";
  sender?: {
    _id?: string;
    id?: string;
    username?: string;
    profilePicture?: string;
  };
  from?: {
    _id?: string;
    id?: string;
    username?: string;
  };
  senderId?: string;
  receiverId?: string;
  createdAt?: string;
}

export interface ListFriendRequestsResponse {
  requests?: FriendRequestItem[];
  friendRequests?: FriendRequestItem[];
  data?: FriendRequestItem[] | { requests?: FriendRequestItem[]; friendRequests?: FriendRequestItem[] };
}

export type RelationStatus = "none" | "pending" | "friends" | "blocked";

function getHeaders(): HeadersInit {
  const token = localStorage.getItem("token");
  return {
    "Content-Type": "application/json",
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

async function handleResponse<T>(res: Response): Promise<T> {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const errorMessage =
      (data as { message?: string }).message || `Request failed with status ${res.status}`;
    throw new Error(errorMessage);
  }
  return data as T;
}

// 1) جلب طلبات الصداقة
export function listFriendRequests(): Promise<ListFriendRequestsResponse | FriendRequestItem[]> {
  return fetch(`${BASE_URL}/api/v1/user/friend-request`, {
    method: "GET",
    headers: getHeaders(),
  }).then((res) => handleResponse<ListFriendRequestsResponse | FriendRequestItem[]>(res));
}

// 2) إرسال طلب صداقة إلى مستخدم
export function sendFriendRequest(userId: string): Promise<ApiMessageResponse> {
  return fetch(`${BASE_URL}/api/v1/user/friend-request/${userId}`, {
    method: "POST",
    headers: getHeaders(),
  }).then((res) => handleResponse<ApiMessageResponse>(res));
}

// 3) قبول طلب صداقة
export function acceptFriendRequest(requestId: string): Promise<ApiMessageResponse> {
  return fetch(`${BASE_URL}/api/v1/user/friend-request/${requestId}/accept`, {
    method: "PATCH",
    headers: getHeaders(),
  }).then((res) => handleResponse<ApiMessageResponse>(res));
}

// 4) رفض طلب صداقة
export function rejectFriendRequest(requestId: string): Promise<ApiMessageResponse> {
  return fetch(`${BASE_URL}/api/v1/user/friend-request/${requestId}/reject`, {
    method: "DELETE",
    headers: getHeaders(),
  }).then((res) => handleResponse<ApiMessageResponse>(res));
}

// 5) إزالة صديق
export function removeFriend(userId: string): Promise<ApiMessageResponse> {
  return fetch(`${BASE_URL}/api/v1/user/friend/${userId}`, {
    method: "DELETE",
    headers: getHeaders(),
  }).then((res) => handleResponse<ApiMessageResponse>(res));
}

// 6) حظر مستخدم
export function blockUser(userId: string): Promise<ApiMessageResponse> {
  return fetch(`${BASE_URL}/api/v1/user/block/${userId}`, {
    method: "PATCH",
    headers: getHeaders(),
  }).then((res) => handleResponse<ApiMessageResponse>(res));
}

// 7) إلغاء حظر مستخدم
export function unblockUser(userId: string): Promise<ApiMessageResponse> {
  return fetch(`${BASE_URL}/api/v1/user/unblock/${userId}`, {
    method: "PATCH",
    headers: getHeaders(),
  }).then((res) => handleResponse<ApiMessageResponse>(res));
}