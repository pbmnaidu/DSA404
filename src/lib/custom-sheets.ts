import { createClient } from "@/integrations/supabase/client";
import { isGuestUser } from "./guest-data";
import { type CustomSheet, validateCustomSheet } from "./custom-sheet-model";

const guestKey = "dsa404_custom_sheets_v1";
function guestSheets(): CustomSheet[] {
  if (typeof window === "undefined") return [];
  try { return JSON.parse(localStorage.getItem(guestKey) || "[]"); } catch { return []; }
}

export async function loadCustomSheets(userId: string): Promise<CustomSheet[]> {
  if (isGuestUser(userId)) return guestSheets();
  const { data, error } = await createClient().from("custom_sheets").select("id, name, problems, updated_at").eq("user_id", userId).order("updated_at", { ascending: false });
  if (error) throw new Error(error.message);
  return (data || []).map((r: any) => ({ id: r.id, name: r.name, problems: r.problems, updatedAt: r.updated_at }));
}

export async function saveCustomSheet(userId: string, sheet: CustomSheet): Promise<void> {
  const errorMessage = validateCustomSheet(sheet.name, sheet.problems);
  if (errorMessage) throw new Error(errorMessage);
  if (isGuestUser(userId)) {
    localStorage.setItem(guestKey, JSON.stringify([...guestSheets().filter(s => s.id !== sheet.id), sheet]));
    return;
  }
  const { error } = await createClient().from("custom_sheets").upsert({
    id: sheet.id, user_id: userId, name: sheet.name.trim(), problems: sheet.problems, updated_at: sheet.updatedAt,
  });
  if (error) throw new Error(error.message);
}

export async function deleteCustomSheet(userId: string, id: string): Promise<void> {
  if (isGuestUser(userId)) {
    localStorage.setItem(guestKey, JSON.stringify(guestSheets().filter(s => s.id !== id)));
    return;
  }
  const { error } = await createClient().from("custom_sheets").delete().eq("user_id", userId).eq("id", id);
  if (error) throw new Error(error.message);
}

export async function getCustomSheet(userId: string, id: string): Promise<CustomSheet> {
  const sheet = (await loadCustomSheets(userId)).find(s => s.id === id);
  if (!sheet) throw new Error("Custom sheet was not found.");
  return sheet;
}
