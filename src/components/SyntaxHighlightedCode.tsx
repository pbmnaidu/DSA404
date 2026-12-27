"use client";

import { useMemo, useState } from "react";
import { Check, Copy, ChevronDown, ChevronUp, Download } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import type { ChatCodeLanguage } from "@/lib/study-circle-chat";
import { buildCodeDownloadFilename } from "@/lib/study-circle-url-utils";

type TokenKind = "plain" | "comment" | "string" | "keyword" | "number" | "type" | "fn";

interface Token {
  kind: TokenKind;
  value: string;
}

const KEYWORD_SETS: Record<string, Set<string>> = {
  python: new Set([
    "def", "class", "return", "if", "elif", "else", "for", "while", "break", "continue",
    "pass", "import", "from", "as", "try", "except", "finally", "raise", "with", "yield",
    "lambda", "and", "or", "not", "in", "is", "True", "False", "None", "async", "await",
    "global", "nonlocal", "assert", "del",
  ]),
  c_like: new Set([
    "if", "else", "for", "while", "do", "switch", "case", "break", "continue", "return",
    "default", "class", "struct", "enum", "typedef", "using", "namespace", "public",
    "private", "protected", "static", "const", "final", "virtual", "override", "new",
    "delete", "try", "catch", "throw", "throws", "finally", "import", "export", "from",
    "function", "async", "await", "let", "var", "interface", "type", "extends", "implements",
    "true", "false", "null", "nullptr", "undefined", "this", "super", "sizeof", "template",
    "typename", "auto", "include", "define", "void", "fn", "mut", "pub", "impl", "match",
    "func", "package", "defer", "go", "range", "select", "struct",
  ]),
  sql: new Set([
    "SELECT", "FROM", "WHERE", "JOIN", "INNER", "LEFT", "RIGHT", "FULL", "ON", "GROUP",
    "BY", "ORDER", "ASC", "DESC", "HAVING", "LIMIT", "OFFSET", "INSERT", "INTO", "VALUES",
    "UPDATE", "SET", "DELETE", "CREATE", "TABLE", "ALTER", "DROP", "AS", "AND", "OR", "NOT",
    "NULL", "IS", "IN", "LIKE", "BETWEEN", "DISTINCT", "COUNT", "SUM", "AVG", "MIN", "MAX",
    "CASE", "WHEN", "THEN", "ELSE", "END", "UNION", "ALL", "EXISTS",
  ]),
};

const TYPE_WORDS = new Set([
  "int", "long", "double", "float", "char", "bool", "boolean", "string", "String", "number",
  "vector", "map", "unordered_map", "set", "unordered_set", "pair", "queue", "stack",
  "priority_queue", "List", "Map", "Set", "ArrayList", "HashMap", "HashSet", "Integer",
  "Long", "Double", "Boolean", "Object", "dict", "list", "tuple", "str", "bytes",
  "size_t", "uint32_t", "int64_t", "i32", "i64", "usize", "f64", "Option", "Result",
]);

function tokenizeLine(line: string, language: string): Token[] {
  const norm = language.toLowerCase();
  const isPython = norm === "python";
  const isSql = norm === "sql";
  const keywords = isPython ? KEYWORD_SETS.python : isSql ? KEYWORD_SETS.sql : KEYWORD_SETS.c_like;

  const tokens: Token[] = [];
  let i = 0;

  while (i < line.length) {
    const ch = line[i];
    const next = line[i + 1];

    // Comments
    if (
      (isPython && ch === "#") ||
      (isSql && ch === "-" && next === "-") ||
      (!isPython && !isSql && ch === "/" && next === "/")
    ) {
      tokens.push({ kind: "comment", value: line.slice(i) });
      break;
    }

    // Block comment slice on single line
    if (!isPython && ch === "/" && next === "*") {
      const end = line.indexOf("*/", i + 2);
      if (end !== -1) {
        tokens.push({ kind: "comment", value: line.slice(i, end + 2) });
        i = end + 2;
        continue;
      }
      tokens.push({ kind: "comment", value: line.slice(i) });
      break;
    }

    // Strings
    if (ch === '"' || ch === "'" || ch === "`") {
      let j = i + 1;
      while (j < line.length) {
        if (line[j] === "\\") {
          j += 2;
          continue;
        }
        if (line[j] === ch) {
          j += 1;
          break;
        }
        j += 1;
      }
      tokens.push({ kind: "string", value: line.slice(i, j) });
      i = j;
      continue;
    }

    // Numbers
    if (/\d/.test(ch)) {
      let j = i + 1;
      while (j < line.length && /[\d._xXa-fA-F]/.test(line[j])) j++;
      tokens.push({ kind: "number", value: line.slice(i, j) });
      i = j;
      continue;
    }

    // Identifiers / keywords / types / function calls
    if (/[A-Za-z_]/.test(ch)) {
      let j = i + 1;
      while (j < line.length && /[A-Za-z0-9_]/.test(line[j])) j++;
      const word = line.slice(i, j);
      const cmp = isSql ? word.toUpperCase() : word;

      if (keywords.has(cmp)) {
        tokens.push({ kind: "keyword", value: word });
      } else if (TYPE_WORDS.has(word)) {
        tokens.push({ kind: "type", value: word });
      } else if (line[j] === "(") {
        tokens.push({ kind: "fn", value: word });
      } else {
        tokens.push({ kind: "plain", value: word });
      }
      i = j;
      continue;
    }

    tokens.push({ kind: "plain", value: ch });
    i += 1;
  }

  return tokens;
}

const TOKEN_CLASSES: Record<TokenKind, string> = {
  plain: "text-zinc-100",
  comment: "text-zinc-500 italic",
  string: "text-emerald-300",
  keyword: "text-sky-400 font-semibold",
  number: "text-amber-300",
  type: "text-violet-300",
  fn: "text-orange-300",
};

export function SyntaxHighlightedCode({
  code,
  language,
  className,
  collapseAfterLines = 18,
  downloadLabel,
}: {
  code: string;
  language: string;
  className?: string;
  collapseAfterLines?: number;
  downloadLabel?: string;
}) {
  const [copied, setCopied] = useState(false);
  const [expanded, setExpanded] = useState(false);

  const lines = useMemo(() => code.replace(/\r\n/g, "\n").split("\n"), [code]);
  const isLong = lines.length > collapseAfterLines;
  const visibleLines = isLong && !expanded ? lines.slice(0, collapseAfterLines) : lines;

  const tokenizedLines = useMemo(
    () => visibleLines.map((line) => tokenizeLine(line, language)),
    [visibleLines, language]
  );

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      toast.success("Code copied to clipboard!");
      setTimeout(() => setCopied(false), 1800);
    } catch {
      toast.error("Could not copy code.");
    }
  };

  const handleDownload = () => {
    try {
      const filename = buildCodeDownloadFilename(
        language as ChatCodeLanguage,
        downloadLabel
      );
      const blob = new Blob([code], { type: "text/plain;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      toast.success(`Downloaded ${filename}`);
    } catch {
      toast.error("Could not download code file.");
    }
  };

  return (
    <div
      className={cn(
        "overflow-hidden rounded-xl border border-zinc-800 bg-zinc-950 text-zinc-100 shadow-inner",
        className
      )}
    >
      {/* Toolbar */}
      <div className="flex items-center justify-between gap-2 border-b border-zinc-800 bg-zinc-900/90 px-3 py-1.5">
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center rounded-md bg-primary/20 px-2 py-0.5 font-mono text-[10px] font-semibold text-primary">
            {language}
          </span>
          <span className="text-[10px] font-mono text-zinc-400">
            {lines.length} line{lines.length === 1 ? "" : "s"}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleDownload}
            className="inline-flex items-center gap-1 rounded-md border border-zinc-700 bg-zinc-800 px-2 py-0.5 text-[11px] font-medium text-zinc-200 transition-colors hover:bg-zinc-700 cursor-pointer"
            title="Download as code file"
          >
            <Download className="size-3" />
            <span className="hidden sm:inline">Download</span>
          </button>

          <button
            type="button"
            onClick={() => void handleCopy()}
            className="inline-flex items-center gap-1 rounded-md border border-zinc-700 bg-zinc-800 px-2 py-0.5 text-[11px] font-medium text-zinc-200 transition-colors hover:bg-zinc-700 cursor-pointer"
          >
            {copied ? (
              <>
                <Check className="size-3 text-emerald-400" />
                Copied
              </>
            ) : (
              <>
                <Copy className="size-3" />
                Copy Code
              </>
            )}
          </button>
        </div>
      </div>

      {/* Code body */}
      <div className="overflow-x-auto p-3 text-[12px] leading-relaxed font-mono">
        <pre className="m-0">
          <code>
            {tokenizedLines.map((lineTokens, lineIdx) => (
              <div key={lineIdx} className="flex">
                <span
                  aria-hidden="true"
                  className="mr-3 inline-block w-6 shrink-0 select-none text-right text-zinc-600"
                >
                  {lineIdx + 1}
                </span>
                <span className="whitespace-pre">
                  {lineTokens.length === 0 ? " " : null}
                  {lineTokens.map((tok, tokIdx) => (
                    <span key={tokIdx} className={TOKEN_CLASSES[tok.kind]}>
                      {tok.value}
                    </span>
                  ))}
                </span>
              </div>
            ))}
          </code>
        </pre>
      </div>

      {isLong && (
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="flex w-full items-center justify-center gap-1 border-t border-zinc-800 bg-zinc-900/70 py-1.5 text-[11px] font-medium text-zinc-300 transition-colors hover:bg-zinc-800 cursor-pointer"
        >
          {expanded ? (
            <>
              <ChevronUp className="size-3.5" />
              Collapse code
            </>
          ) : (
            <>
              <ChevronDown className="size-3.5" />
              Show all {lines.length} lines
            </>
          )}
        </button>
      )}
    </div>
  );
}
