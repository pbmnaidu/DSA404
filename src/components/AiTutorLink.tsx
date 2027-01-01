"use client";

import { Copy, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { getChatGPTAiPromptUrl } from "@/lib/aiTutorPrompt";
import { cn } from "@/lib/utils";

export function AiTutorLink({ problemName, className }: { problemName: string; className?: string }) {
  const url = getChatGPTAiPromptUrl(problemName);
  async function copyPrompt() {
    try {
      await navigator.clipboard.writeText(new URL(url).searchParams.get("q") || "");
      toast.success("Tutor prompt copied");
    } catch {
      toast.error("Could not copy the prompt");
    }
  }
  return (
    <span className="inline-flex items-center gap-1">
      <a href={url} target="_blank" rel="noopener noreferrer" className={cn("inline-flex items-center gap-1.5 rounded-lg border border-border bg-muted px-2.5 py-1.5 text-xs font-semibold text-success", className)}>
        <Sparkles className="size-3.5" /> AI Tutor · ChatGPT
      </a>
      <button type="button" onClick={copyPrompt} aria-label={`Copy tutor prompt for ${problemName}`} title="Copy tutor prompt" className="rounded-lg border border-border p-1.5 text-muted-foreground hover:text-foreground">
        <Copy className="size-3.5" />
      </button>
    </span>
  );
}
