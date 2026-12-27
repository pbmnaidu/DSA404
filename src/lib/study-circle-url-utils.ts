// src/lib/study-circle-url-utils.ts
// Safe client/server helpers for detecting coding question URLs, extracting
// readable titles/platforms, mapping code languages to file extensions, and
// validating local text-code file imports (zero external storage required).

import type { ChatCodeLanguage, QuestionPlatform } from "./study-circle-chat";

export interface DetectedUrlInfo {
  url: string;
  platform: QuestionPlatform;
  domain: string;
  suggestedTitle: string;
  isCodingPlatform: boolean;
}

const URL_EXTRACT_REGEX = /https?:\/\/[^\s<>"'`)\]]+/gi;

const DOMAIN_PLATFORM_RULES: { match: RegExp; platform: QuestionPlatform }[] = [
  { match: /(^|\.)leetcode\.com$/i, platform: "LeetCode" },
  { match: /(^|\.)codeforces\.com$/i, platform: "Codeforces" },
  { match: /(^|\.)codechef\.com$/i, platform: "CodeChef" },
  { match: /(^|\.)geeksforgeeks\.org$/i, platform: "GeeksforGeeks" },
  { match: /(^|\.)hackerrank\.com$/i, platform: "HackerRank" },
  { match: /(^|\.)hackerearth\.com$/i, platform: "HackerEarth" },
  { match: /(^|\.)atcoder\.jp$/i, platform: "AtCoder" },
];

export const CODE_FILE_EXTENSIONS: Record<ChatCodeLanguage, string> = {
  Python: "py",
  Java: "java",
  C: "c",
  "C++": "cpp",
  JavaScript: "js",
  TypeScript: "ts",
  Go: "go",
  Rust: "rs",
  SQL: "sql",
  Other: "txt",
};

export const EXTENSION_TO_LANGUAGE: Record<string, ChatCodeLanguage> = {
  py: "Python",
  java: "Java",
  c: "C",
  h: "C",
  cpp: "C++",
  cc: "C++",
  cxx: "C++",
  hpp: "C++",
  js: "JavaScript",
  mjs: "JavaScript",
  cjs: "JavaScript",
  jsx: "JavaScript",
  ts: "TypeScript",
  tsx: "TypeScript",
  go: "Go",
  rs: "Rust",
  sql: "SQL",
  txt: "Other",
};

export const ALLOWED_CODE_IMPORT_ACCEPT =
  ".py,.java,.c,.h,.cpp,.cc,.cxx,.hpp,.js,.mjs,.cjs,.jsx,.ts,.tsx,.go,.rs,.sql,.txt";

export function isSafeHttpUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw.trim());
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

function titleCaseSlug(slug: string): string {
  return decodeURIComponent(slug)
    .replace(/[-_]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .split(" ")
    .map((word) => {
      if (!word) return "";
      if (/^[0-9]+[a-zA-Z]?$/.test(word)) return word.toUpperCase();
      return word.charAt(0).toUpperCase() + word.slice(1);
    })
    .join(" ");
}

export function inspectQuestionUrl(rawUrl: string): DetectedUrlInfo | null {
  const cleaned = rawUrl.trim().replace(/[.,;:!?]+$/, "");
  if (!isSafeHttpUrl(cleaned)) return null;

  let parsed: URL;
  try {
    parsed = new URL(cleaned);
  } catch {
    return null;
  }

  const host = parsed.hostname.replace(/^www\./i, "");
  let platform: QuestionPlatform = "Custom / Other";
  let isCodingPlatform = false;
  for (const rule of DOMAIN_PLATFORM_RULES) {
    if (rule.match.test(parsed.hostname)) {
      platform = rule.platform;
      isCodingPlatform = true;
      break;
    }
  }

  const segments = parsed.pathname.split("/").filter(Boolean);
  let suggestedTitle = "";

  // Platform-specific readable slug extraction
  if (platform === "LeetCode") {
    const pIdx = segments.indexOf("problems");
    if (pIdx >= 0 && segments[pIdx + 1]) {
      suggestedTitle = titleCaseSlug(segments[pIdx + 1]);
    }
  } else if (platform === "Codeforces") {
    const pIdx = segments.indexOf("problem");
    if (pIdx >= 0 && segments[pIdx + 1] && segments[pIdx + 2]) {
      suggestedTitle = `Codeforces ${segments[pIdx + 1]}${segments[pIdx + 2].toUpperCase()}`;
    } else if (segments.includes("contest") && segments[1]) {
      suggestedTitle = `Codeforces Contest ${segments[1]}`;
    }
  } else if (platform === "CodeChef") {
    const pIdx = segments.indexOf("problems");
    if (pIdx >= 0 && segments[pIdx + 1]) {
      suggestedTitle = titleCaseSlug(segments[pIdx + 1]);
    }
  } else if (platform === "GeeksforGeeks") {
    const pIdx = segments.indexOf("problems");
    if (pIdx >= 0 && segments[pIdx + 1]) {
      suggestedTitle = titleCaseSlug(segments[pIdx + 1]);
    }
  } else if (platform === "HackerRank") {
    const cIdx = segments.indexOf("challenges");
    if (cIdx >= 0 && segments[cIdx + 1]) {
      suggestedTitle = titleCaseSlug(segments[cIdx + 1]);
    }
  } else if (platform === "AtCoder") {
    const tIdx = segments.indexOf("tasks");
    if (tIdx >= 0 && segments[tIdx + 1]) {
      suggestedTitle = segments[tIdx + 1].toUpperCase();
    }
  }

  // Generic fallback for any other URL
  if (!suggestedTitle) {
    const lastSeg = [...segments].reverse().find((s) => s && s !== "1" && s !== "description");
    if (lastSeg && lastSeg.length <= 80) {
      suggestedTitle = titleCaseSlug(lastSeg.replace(/\.(html?|php|aspx)$/i, ""));
    } else {
      suggestedTitle = host;
    }
  }

  return {
    url: cleaned,
    platform,
    domain: host,
    suggestedTitle: suggestedTitle.slice(0, 120) || host,
    isCodingPlatform,
  };
}

export function extractUrlsFromText(text: string): DetectedUrlInfo[] {
  if (!text) return [];
  const matches = text.match(URL_EXTRACT_REGEX) ?? [];
  const seen = new Set<string>();
  const results: DetectedUrlInfo[] = [];

  for (const raw of matches) {
    const info = inspectQuestionUrl(raw);
    if (!info || seen.has(info.url)) continue;
    seen.add(info.url);
    results.push(info);
    if (results.length >= 5) break;
  }

  return results;
}

export function splitTextWithUrls(
  text: string
): Array<{ kind: "text"; value: string } | { kind: "url"; value: string }> {
  const parts: Array<{ kind: "text"; value: string } | { kind: "url"; value: string }> = [];
  if (!text) return parts;

  let lastIndex = 0;
  const regex = new RegExp(URL_EXTRACT_REGEX.source, "gi");
  let match: RegExpExecArray | null;

  while ((match = regex.exec(text)) !== null) {
    const rawMatch = match[0];
    const cleanUrl = rawMatch.replace(/[.,;:!?]+$/, "");
    const trailing = rawMatch.slice(cleanUrl.length);

    if (match.index > lastIndex) {
      parts.push({ kind: "text", value: text.slice(lastIndex, match.index) });
    }
    if (isSafeHttpUrl(cleanUrl)) {
      parts.push({ kind: "url", value: cleanUrl });
      if (trailing) parts.push({ kind: "text", value: trailing });
    } else {
      parts.push({ kind: "text", value: rawMatch });
    }
    lastIndex = match.index + rawMatch.length;
  }

  if (lastIndex < text.length) {
    parts.push({ kind: "text", value: text.slice(lastIndex) });
  }
  return parts;
}

export function detectLanguageFromFilename(filename: string): ChatCodeLanguage | null {
  const dot = filename.lastIndexOf(".");
  if (dot < 0) return null;
  const ext = filename.slice(dot + 1).toLowerCase();
  return EXTENSION_TO_LANGUAGE[ext] ?? null;
}

export function buildCodeDownloadFilename(
  language: ChatCodeLanguage,
  label?: string
): string {
  const ext = CODE_FILE_EXTENSIONS[language] ?? "txt";
  const base = (label || "solution")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  return `${base || "solution"}.${ext}`;
}
