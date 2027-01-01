import { createClient } from "@/integrations/supabase/client";
import { isGuestUser } from "./guest-data";

export type UxEvent = "task_started" | "review_completed" | "execution_succeeded" | "execution_failed" | "resource_opened" | "sheet_followed";

// Best effort, with no problem titles, source code, handles or URLs collected.
export function recordUxEvent(userId: string | null | undefined, event: UxEvent) {
  if (!userId) return;
  if (isGuestUser(userId)) return;
  void createClient().from("ux_events").insert({ user_id: userId, event }).then(({ error }: any) => {
    if (error) console.warn("[ux-events] Could not record event", error.message);
  });
}
