"use client";
import { useEffect, useState } from "react";
import { loadCustomSheets } from "@/lib/custom-sheets";
import type { CustomSheet } from "@/lib/custom-sheet-model";
import type { SheetMeta } from "@/lib/sheets-data";

export function customSheetMeta(sheet: CustomSheet): SheetMeta {
  return {
    id: sheet.id, name: sheet.name, shortName: sheet.name, author: "You", channel: "Custom",
    description: "Your custom learning sheet.", problemCount: sheet.problems.length,
    topicCount: new Set(sheet.problems.map(p => p.topic)).size, badge: "Custom",
    badgeColor: "bg-muted text-foreground border-border", excelFile: "", excelFileName: "",
  };
}

export function useCustomSheets(userId: string | null | undefined) {
  const [sheets, setSheets] = useState<CustomSheet[]>([]);
  useEffect(() => {
    if (!userId) return;
    let alive = true;
    loadCustomSheets(userId).then(s => { if (alive) setSheets(s); }).catch(() => {});
    return () => { alive = false; };
  }, [userId]);
  return sheets;
}
