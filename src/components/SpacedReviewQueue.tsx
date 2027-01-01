"use client";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { useSettings } from "@/hooks/useSettings";
import { useTopicReminders } from "@/hooks/useTopicReminders";
import { Button } from "@/components/ui/button";
import { todayIso } from "@/lib/plan";
import { firstReview, nextReview, loadReviewQueue, saveReviewQueue, type ReviewEntry } from "@/lib/review-queue";
import { recordUxEvent } from "@/lib/ux-events";

export function SpacedReviewQueue({ flagged }: { flagged: string[] }) {
  const { userId } = useSettings();
  const { addReminder } = useTopicReminders();
  const [entries, setEntries] = useState<ReviewEntry[]>([]);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  useEffect(() => {
    let alive = true;
    loadReviewQueue(userId).then(e => { if (alive) setEntries(e); })
      .catch(e => { if (alive) setError(e.message); }).finally(() => { if (alive) setBusy(false); });
    return () => { alive = false; };
  }, [userId]);
  async function save(next: ReviewEntry[]) {
    setBusy(true);
    try { await saveReviewQueue(userId, next); setEntries(next); setError(""); return true; }
    catch (e) { setError(e instanceof Error ? e.message : "Could not save reviews."); return false; }
    finally { setBusy(false); }
  }
  async function remind(entry: ReviewEntry) {
    const date = entry.due < todayIso() ? todayIso() : entry.due;
    try {
      await addReminder({ topic: entry.name, date, time: "19:00", note: "Spaced review" });
      toast.success("Reminder scheduled for 7 PM");
    } catch { toast.error("Could not schedule reminder"); }
  }
  return <section className="space-y-3 rounded-lg border border-border bg-card p-4">
    <h2 className="text-lg font-semibold">Spaced review queue</h2>
    <p className="text-sm text-muted-foreground">Add flagged problems voluntarily. Each review moves the next date to a longer interval.</p>
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    {flagged.filter(n => !entries.some(e => e.name === n)).map(name =>
      <Button key={name} disabled={busy} variant="outline" size="sm" onClick={() => void save([...entries, firstReview(name)])}>Add {name}</Button>)}
    {!entries.length && <p className="text-sm text-muted-foreground">Flag a problem in Today to add it here.</p>}
    {entries.map(entry => <div key={entry.name} className="space-y-2 border-t border-border pt-3">
      <p className="font-medium">{entry.name} <span className="text-xs text-muted-foreground">· {entry.due <= todayIso() ? "Due now" : entry.due}</span></p>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" disabled={busy} onClick={async () => { if (await save(entries.map(e => e.name === entry.name ? nextReview(e) : e))) recordUxEvent(userId, "review_completed"); }}>Reviewed</Button>
        <Button size="sm" variant="outline" onClick={() => void remind(entry)}>Remind at 7 PM</Button>
        <Button size="sm" variant="ghost" disabled={busy} onClick={() => void save(entries.filter(e => e.name !== entry.name))}>Remove</Button>
      </div>
    </div>)}
  </section>;
}
