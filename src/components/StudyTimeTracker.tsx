"use client";

import { useState } from "react";
import { Clock3, Plus } from "lucide-react";
import { toast } from "sonner";
import { CORE404_TOTAL_ESTIMATED_HOURS } from "@/lib/core404-roadmap";
import { useStudyTime } from "@/hooks/useStudyTime";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";

export function StudyTimeTracker({ userId, sheetId, topic, patternId, compact = false }: { userId: string | null; sheetId?: string; topic?: string; patternId?: string; compact?: boolean }) {
 const [open, setOpen] = useState(false); const [minutes, setMinutes] = useState("30"); const [saving, setSaving] = useState(false);
 const time = useStudyTime(userId, CORE404_TOTAL_ESTIMATED_HOURS);
 const submit = async () => {
  const value = Number(minutes); if (!Number.isFinite(value) || value <= 0 || value > 1440) { toast.error("Enter a duration between 1 and 1,440 minutes."); return; }
  setSaving(true); try { await time.log(value, { sheetId, topic, patternId }); toast.success(`${value} minutes logged`); setOpen(false); } catch (e) { toast.error(e instanceof Error ? e.message : "Could not log study time."); } finally { setSaving(false); }
 };
 const h = (value: number) => `${value.toFixed(value >= 10 ? 0 : 1)}h`;
 return <section className={compact ? "rounded-lg border border-border bg-card p-4" : "rounded-lg border border-border bg-card p-5 shadow-sm"} aria-label="Study time tracker">
  <div className="flex flex-wrap items-start justify-between gap-3"><div><p className="flex items-center gap-2 text-sm font-bold"><Clock3 className="size-4 text-primary" aria-hidden="true" /> Study time</p><p className="mt-1 text-xs text-muted-foreground">Estimates combine workbook primer, guided-solving, and revision hours. Only logged time counts as completed.</p></div>
   <Dialog open={open} onOpenChange={setOpen}><DialogTrigger asChild><Button size="sm" className="gap-2"><Plus className="size-4" aria-hidden="true" /> Log study time</Button></DialogTrigger><DialogContent><DialogHeader><DialogTitle>Log study time</DialogTitle><DialogDescription>Record time you explicitly studied. It is never inferred from solved problems.</DialogDescription></DialogHeader><div className="grid gap-2"><Label htmlFor="study-minutes">Minutes studied</Label><Input id="study-minutes" inputMode="numeric" type="number" min="1" max="1440" value={minutes} onChange={(e) => setMinutes(e.target.value)} autoFocus /><p className="text-xs text-muted-foreground">{topic ? `This entry will be associated with ${topic}.` : "You can log time without a topic."}</p></div><DialogFooter><Button onClick={submit} disabled={saving}>{saving ? "Saving…" : "Save time"}</Button></DialogFooter></DialogContent></Dialog></div>
  <div className="mt-4 grid grid-cols-3 gap-2 text-center"><div><p className="text-lg font-bold tabular-nums">{h(time.completedHours)}</p><p className="text-[11px] text-muted-foreground">logged</p></div><div><p className="text-lg font-bold tabular-nums">{h(CORE404_TOTAL_ESTIMATED_HOURS)}</p><p className="text-[11px] text-muted-foreground">estimated</p></div><div><p className="text-lg font-bold tabular-nums">{h(time.remainingHours)}</p><p className="text-[11px] text-muted-foreground">remaining</p></div></div>
  <Progress value={time.percentage} className="mt-3 h-2" aria-label={`Study time: ${h(time.completedHours)} logged of ${h(CORE404_TOTAL_ESTIMATED_HOURS)} estimated`} />
 </section>;
}
