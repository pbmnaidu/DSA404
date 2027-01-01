"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import { usePlan } from "@/hooks/usePlan";
import { useCustomSheets } from "@/hooks/useCustomSheets";
import { useProblemCompletions } from "@/hooks/useProblemCompletions";
import { CURATED_SHEETS, getProblemsForSheet, getSheetMeta } from "@/lib/sheets-data";

export default function CoveragePage() {
  const { userId, activeSheet, days } = usePlan();
  const custom = useCustomSheets(userId);
  const { completed } = useProblemCompletions();
  const [mode, setMode] = useState<"coverage" | "weak">("coverage");
  const [scope, setScope] = useState("all");
  const sheets = [...CURATED_SHEETS.map(s => ({ id: s.id, name: s.shortName, problems: getProblemsForSheet(s.id) })),
    ...custom.map(s => ({ id: s.id, name: s.name, problems: s.problems }))];
  const sheet = sheets.find(s => s.id === scope);
  const problems = sheet?.problems || sheets.flatMap(s => s.problems);
  const done = useMemo(() => new Set([...completed, ...days.flatMap(d => d.problems.filter(p => p.done).map(p => p.name))]), [completed, days]);
  const groups = useMemo(() => {
    const map = new Map<string, typeof problems>();
    for (const p of problems) {
      const key = p.pattern || p.topic || "Unclassified";
      map.set(key, [...(map.get(key) || []), p]);
    }
    return [...map].map(([name, items]) => ({ name, items, solved: items.filter(p => done.has(p.name)).length }));
  }, [problems, done]);
  const visible = mode === "weak" ? [...groups].filter(g => g.solved < g.items.length)
    .sort((a, b) => a.solved / a.items.length - b.solved / b.items.length) : groups;
  return <main className="mx-auto max-w-5xl space-y-5 pb-12">
    <header><h1 className="text-3xl font-bold">Patterns & Weak Areas</h1>
      <p className="text-sm text-muted-foreground">Compare source pattern labels and find problems to revisit.</p></header>
    <label className="flex flex-wrap items-center gap-2 text-sm">Sheet scope
      <select className="rounded-md border border-border bg-background p-2" value={scope} onChange={e => setScope(e.target.value)}>
        <option value="all">All sheets</option>
        {sheets.map(s => <option key={s.id} value={s.id}>{s.name}{s.id === activeSheet ? " (active)" : ""}</option>)}
      </select>
    </label>
    <div className="flex flex-wrap gap-2" role="group" aria-label="Coverage view">
      <button aria-pressed={mode === "coverage"} className="rounded-md border border-border px-4 py-2 aria-pressed:bg-primary aria-pressed:text-primary-foreground" onClick={() => setMode("coverage")}>Coverage</button>
      <button aria-pressed={mode === "weak"} className="rounded-md border border-border px-4 py-2 aria-pressed:bg-primary aria-pressed:text-primary-foreground" onClick={() => setMode("weak")}>Weak areas</button>
    </div>
    {mode === "weak" && <p className="text-sm text-muted-foreground">Ordered by lowest completion rate. This is a study suggestion based on progress.</p>}
    <div className="grid gap-3 md:grid-cols-2">
      {visible.map(g => {
        const next = g.items.find(p => !done.has(p.name));
        return <article key={g.name} className="space-y-2 rounded-lg border border-border bg-card p-4">
          <h2 className="font-semibold">{g.name}</h2>
          <p className="text-sm text-muted-foreground">{g.solved} of {g.items.length} completed</p>
          {scope === "all" && <p className="text-xs text-muted-foreground">
            {sheets.filter(s => s.problems.some(p => (p.pattern || p.topic || "Unclassified") === g.name))
              .map(s => s.name).join(" · ")}
          </p>}
          <progress className="h-2 w-full accent-primary" value={g.solved} max={g.items.length} aria-label={g.name + " completion"} />
          {next && <Link className="block text-sm font-semibold text-primary underline" href={`/problems?q=${encodeURIComponent(next.name)}`}>Practice {next.name}</Link>}
        </article>;
      })}
    </div>
  </main>;
}
