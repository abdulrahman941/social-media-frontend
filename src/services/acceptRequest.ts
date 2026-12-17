import { ApiError, acceptFriendRequest } from "../api/apiClient";

export async function onAcceptFriendRequest(requestId: string) {
  try {
    const res = await acceptFriendRequest(requestId);
    console.log("تم قبول طلب الصداقة:", res.message || res);
    return res;
  } catch (error) {
    if (error instanceof ApiError) {
      console.error(`خطأ (${error.status}):`, error.message, error.data);
    } else {
      console.error("خطأ غير متوقع:", error);
    }
    throw error;
  }
}