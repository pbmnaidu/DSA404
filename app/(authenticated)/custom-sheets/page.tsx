"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { useSettings } from "@/hooks/useSettings";
import { usePlan } from "@/hooks/usePlan";
import { deleteCustomSheet, loadCustomSheets, saveCustomSheet } from "@/lib/custom-sheets";
import { validateCustomSheet, type CustomSheet } from "@/lib/custom-sheet-model";
import type { MasterProblem } from "@/lib/master-problems";
import { recordUxEvent } from "@/lib/ux-events";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

// One row per problem, in the order the learner wants to study it.
function parseRows(text: string, existing: MasterProblem[]): MasterProblem[] {
  return text.split("\n").filter(line => line.trim()).map((line, index) => {
    const [topic = "", name = "", link = "", level = "Medium"] = line.split("|").map(s => s.trim());
    const previous = existing.find(p => p.name === name && p.link === link);
    const difficulty = level || "Medium";
    let platform = "Other";
    try {
      const host = new URL(link).hostname.toLowerCase();
      if (host === "leetcode.com" || host.endsWith(".leetcode.com")) platform = "LeetCode";
      else if (host === "geeksforgeeks.org" || host.endsWith(".geeksforgeeks.org")) platform = "GeeksforGeeks";
      else if (host === "codechef.com" || host.endsWith(".codechef.com")) platform = "CodeChef";
      else if (host === "hackerrank.com" || host.endsWith(".hackerrank.com")) platform = "HackerRank";
    } catch {}
    return {
      id: previous?.id || crypto.randomUUID(), name, topic, link, platform,
      difficulty, pattern: topic || "General", level: "Level 1", topicNo: index + 1,
    };
  });
}

export default function CustomSheetsPage() {
  const { userId, update } = useSettings();
  const { activeSheet, switchSheet } = usePlan();
  const [sheets, setSheets] = useState<CustomSheet[]>([]);
  const [editing, setEditing] = useState<CustomSheet | null>(null);
  const [name, setName] = useState("");
  const [rows, setRows] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let alive = true;
    loadCustomSheets(userId).then(s => { if (alive) setSheets(s); })
      .catch(e => { if (alive) setError(e.message); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [userId]);

  function reset() { setEditing(null); setName(""); setRows(""); setError(""); }
  function edit(sheet: CustomSheet) {
    setEditing(sheet); setName(sheet.name); setError("");
    setRows(sheet.problems.map(p => [p.topic || "General", p.name, p.link, p.difficulty].join(" | ")).join("\n"));
  }
  async function save(event: React.FormEvent) {
    event.preventDefault();
    const problems = parseRows(rows, editing?.problems || []);
    const invalid = validateCustomSheet(name, problems);
    if (invalid) { setError(invalid); return; }
    if (new Set(problems.map(p => p.name.toLowerCase())).size !== problems.length) {
      setError("Use a unique title for each problem."); return;
    }
    const sheet: CustomSheet = { id: editing?.id || `custom-${crypto.randomUUID()}`, name: name.trim(), problems, updatedAt: new Date().toISOString() };
    setBusy(true); setError("");
    try {
      await saveCustomSheet(userId, sheet);
      setSheets(prev => [sheet, ...prev.filter(s => s.id !== sheet.id)]);
      reset(); toast.success("Custom sheet saved");
    } catch (e) { setError(e instanceof Error ? e.message : "Could not save sheet."); }
    finally { setBusy(false); }
  }
  async function follow(sheet: CustomSheet) {
    setBusy(true); setError("");
    try { await switchSheet(sheet.id); await update({ activeSheet: sheet.id }); recordUxEvent(userId, "sheet_followed"); }
    catch (e) { setError(e instanceof Error ? e.message : "Could not follow sheet."); }
    finally { setBusy(false); }
  }
  async function remove(sheet: CustomSheet) {
    if (!window.confirm(`Delete "${sheet.name}"? Its saved plan will no longer be available.`)) return;
    setBusy(true);
    try {
      await deleteCustomSheet(userId, sheet.id);
      setSheets(prev => prev.filter(s => s.id !== sheet.id));
      if (editing?.id === sheet.id) reset();
      toast.success("Sheet deleted");
    } catch (e) { setError(e instanceof Error ? e.message : "Could not delete sheet."); }
    finally { setBusy(false); }
  }
  return <main className="mx-auto max-w-4xl space-y-6 pb-12">
    <header className="space-y-2">
      <Link href="/settings" className="text-sm text-primary underline">Back to settings</Link>
      <h1 className="text-3xl font-bold">Custom sheets</h1>
      <p className="text-sm text-muted-foreground">Create your own ordered problem list and follow it as your daily learning plan.</p>
    </header>
    {error && <p role="alert" className="rounded-md border border-destructive p-3 text-sm text-destructive">{error}</p>}
    <section className="grid gap-3">
      <h2 className="text-xl font-semibold">Your sheets</h2>
      {loading && <p>Loading sheets…</p>}
      {!loading && !sheets.length && <p className="text-sm text-muted-foreground">Create your first sheet below.</p>}
      {sheets.map(sheet => <article key={sheet.id} className="rounded-lg border border-border bg-card p-4">
        <h3 className="font-semibold">{sheet.name}</h3>
        <p className="text-sm text-muted-foreground">{sheet.problems.length} problems · {new Set(sheet.problems.map(p => p.topic)).size} topics</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button disabled={busy || activeSheet === sheet.id} onClick={() => void follow(sheet)}>{activeSheet === sheet.id ? "Following" : "Follow sheet"}</Button>
          <Button variant="outline" disabled={busy || activeSheet === sheet.id} onClick={() => edit(sheet)}>Edit</Button>
          <Button variant="outline" disabled={busy || activeSheet === sheet.id} onClick={() => void remove(sheet)}>Delete</Button>
        </div>
        {activeSheet === sheet.id && <p className="mt-2 text-xs text-muted-foreground">Switch to another sheet in settings before editing or deleting.</p>}
      </article>)}
    </section>
    <form onSubmit={save} className="space-y-4 rounded-lg border border-border bg-card p-4 sm:p-6">
      <h2 className="text-xl font-semibold">{editing ? "Edit sheet" : "Create a sheet"}</h2>
      <div className="space-y-2"><Label htmlFor="sheet-name">Sheet name</Label>
        <Input id="sheet-name" value={name} onChange={e => setName(e.target.value)} maxLength={80} required /></div>
      <div className="space-y-2"><Label htmlFor="sheet-rows">Problems, one per line</Label>
        <p id="sheet-help" className="text-sm text-muted-foreground">Enter topic | title | URL | difficulty (Easy, Medium or Hard). Difficulty is optional.</p>
        <textarea id="sheet-rows" aria-describedby="sheet-help" value={rows} onChange={e => setRows(e.target.value)} required rows={8}
          placeholder={"Arrays | Two Sum | https://leetcode.com/problems/two-sum/ | Easy"}
          className="w-full rounded-md border border-input bg-background p-3 font-mono text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" />
      </div>
      <div className="flex gap-2"><Button disabled={busy} type="submit">Save sheet</Button>
        {editing && <Button type="button" variant="outline" onClick={reset}>Cancel</Button>}</div>
    </form>
  </main>;
}
