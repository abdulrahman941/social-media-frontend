const env = (import.meta as ImportMeta & { env?: Record<string, string | undefined> }).env;
const BASE_URL = env?.VITE_API_BASE_URL || "https://social-media-backend-psi-nine.vercel.app";

export type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

export type QueryValue = string | number | boolean | undefined | null;
export type QueryParams = Record<string, QueryValue>;

export interface RequestOptions {
  method?: HttpMethod;
  body?: unknown;
  headers?: Record<string, string>;
  params?: QueryParams;
  token?: string | null;
  signal?: AbortSignal;
}

export class ApiError extends Error {
  status: number;
  data: unknown;

  constructor(message: string, status: number, data: unknown = null) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.data = data;
  }
}

function getAuthToken(explicitToken?: string | null): string | null {
  if (explicitToken !== undefined) return explicitToken;
  if (typeof window === "undefined") return null;
  return localStorage.getItem("token");
}

function buildUrl(path: string, params?: QueryParams): string {
  const cleanBase = BASE_URL.replace(/\/+$/, "");
  const cleanPath = path.startsWith("/") ? path : `/${path}`;
  const fullUrl = `${cleanBase}${cleanPath}`;

  if (!params) return fullUrl;

  const searchParams = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== "") {
      searchParams.append(key, String(value));
    }
  });

  const queryString = searchParams.toString();
  return queryString ? `${fullUrl}?${queryString}` : fullUrl;
}

export async function request<TResponse = unknown>(
  path: string,
  options: RequestOptions = {}
): Promise<TResponse> {
  const {
    method = "GET",
    body,
    headers = {},
    params,
    token,
    signal,
  } = options;

  const url = buildUrl(path, params);
  const authToken = getAuthToken(token);
  const isFormData = typeof FormData !== "undefined" && body instanceof FormData;

  const finalHeaders: Record<string, string> = {
    ...(isFormData ? {} : { "Content-Type": "application/json" }),
    ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
    ...headers,
  };

  let serializedBody: BodyInit | undefined;
  if (method !== "GET" && body !== undefined && body !== null) {
    if (isFormData) {
      serializedBody = body as FormData;
    } else if (typeof body === "string") {
      serializedBody = body;
    } else {
      serializedBody = JSON.stringify(body);
    }
  }

  const response = await fetch(url, {
    method,
    headers: finalHeaders,
    body: serializedBody,
    signal,
  });

  const contentType = response.headers.get("content-type") || "";
  const isJson = contentType.includes("application/json");
  const payload = isJson
    ? await response.json().catch(() => null)
    : await response.text().catch(() => null);

  if (!response.ok) {
    const errorMsg =
      (typeof payload === "object" &&
        payload !== null &&
        "message" in payload &&
        typeof (payload as { message?: unknown }).message === "string" &&
        (payload as { message: string }).message) ||
      `HTTP Error ${response.status}`;

    throw new ApiError(errorMsg, response.status, payload);
  }

  return payload as TResponse;
}

export const api = {
  get: <T = unknown>(
    path: string,
    params?: QueryParams,
    opts?: Omit<RequestOptions, "method" | "params">
  ) => request<T>(path, { ...opts, method: "GET", params }),

  post: <T = unknown>(
    path: string,
    body?: unknown,
    opts?: Omit<RequestOptions, "method" | "body">
  ) => request<T>(path, { ...opts, method: "POST", body }),

  put: <T = unknown>(
    path: string,
    body?: unknown,
    opts?: Omit<RequestOptions, "method" | "body">
  ) => request<T>(path, { ...opts, method: "PUT", body }),

  patch: <T = unknown>(
    path: string,
    body?: unknown,
    opts?: Omit<RequestOptions, "method" | "body">
  ) => request<T>(path, { ...opts, method: "PATCH", body }),

  delete: <T = unknown>(
    path: string,
    body?: unknown,
    opts?: Omit<RequestOptions, "method" | "body">
  ) => request<T>(path, { ...opts, method: "DELETE", body }),
};

// ==========================================
// Friend Request & Accept Friend Request
// ==========================================

export interface FriendRequestActionResponse {
  message?: string;
  success?: boolean;
  data?: unknown;
}

export const friendRequestApi = {
  list: (params?: QueryParams) =>
    api.get("/api/v1/user/friend-request", params),

  send: (userId: string) =>
    api.post<FriendRequestActionResponse>(`/api/v1/user/friend-request/${userId}`),

  // قبول طلب الصداقة
  accept: (requestId: string) =>
    api.patch<FriendRequestActionResponse>(
      `/api/v1/user/friend-request/${requestId}/accept`
    ),

  reject: (requestId: string) =>
    api.delete<FriendRequestActionResponse>(
      `/api/v1/user/friend-request/${requestId}/reject`
    ),

  removeFriend: (userId: string) =>
    api.delete<FriendRequestActionResponse>(`/api/v1/user/friend/${userId}`),

  blockUser: (userId: string) =>
    api.patch<FriendRequestActionResponse>(`/api/v1/user/block/${userId}`),

  unblockUser: (userId: string) =>
    api.patch<FriendRequestActionResponse>(`/api/v1/user/unblock/${userId}`),
};

// دالة مباشرة لقبول طلب الصداقة
export function acceptFriendRequest(requestId: string) {
  return friendRequestApi.accept(requestId);
}