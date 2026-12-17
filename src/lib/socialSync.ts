export const SOCIAL_UPDATED_EVENT = "social:state-updated";
export const SOCIAL_UPDATED_STORAGE_KEY = "social_state_updated_at";
export const SOCIAL_LAST_ACTION_KEY = "social_last_action";

export function notifySocialStateUpdated(actionMessage?: string): void {
  if (typeof window === "undefined") return;
  const now = String(Date.now());
  try {
    localStorage.setItem(SOCIAL_UPDATED_STORAGE_KEY, now);
    if (actionMessage) {
      localStorage.setItem(SOCIAL_LAST_ACTION_KEY, actionMessage);
    }
  } catch {
    // تجاهل إذا كان التخزين غير متاح
  }
  window.dispatchEvent(
    new CustomEvent(SOCIAL_UPDATED_EVENT, {
      detail: { timestamp: now, message: actionMessage || "" },
    })
  );
}

export function consumeSocialActionMessage(): string {
  if (typeof window === "undefined") return "";
  try {
    const msg = localStorage.getItem(SOCIAL_LAST_ACTION_KEY) || "";
    if (msg) {
      localStorage.removeItem(SOCIAL_LAST_ACTION_KEY);
    }
    return msg;
  } catch {
    return "";
  }
}