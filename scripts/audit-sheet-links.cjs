// Source-only audit. This does not make network requests or verify availability.
const fs = require("fs");
const ts = require("typescript");
require.extensions[".ts"] = (module, filename) => {
  const source = fs.readFileSync(filename, "utf8");
  module._compile(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText, filename);
};
const { CURATED_SHEETS, getProblemsForSheet } = require("../src/lib/sheets-data.ts");
const domains = { LeetCode: "leetcode.com", GeeksforGeeks: "geeksforgeeks.org", GFG: "geeksforgeeks.org",
  HackerRank: "hackerrank.com", CodeChef: "codechef.com", Codeforces: "codeforces.com" };
const findings = [];
const secondarySearches = [];
for (const sheet of CURATED_SHEETS) for (const problem of getProblemsForSheet(sheet.id)) {
  let url;
  try { url = new URL(problem.link); } catch {}
  const expected = domains[problem.platform];
  const host = url?.hostname.toLowerCase();
  const reason = !url || !["http:", "https:"].includes(url.protocol) ? "Invalid URL"
    : expected && host !== expected && !host.endsWith("." + expected) ? "Platform mismatch"
    : url.searchParams.has("q") || url.searchParams.has("search") || url.searchParams.has("gq") ? "Search URL"
    : null;
  if (reason) findings.push({ sheet: sheet.id, id: problem.id, name: problem.name, platform: problem.platform, link: problem.link, reason });
  if (problem.gfgLink) {
    try {
      const secondary = new URL(problem.gfgLink);
      if (secondary.hostname.includes("duckduckgo.") || secondary.searchParams.has("q") || secondary.searchParams.has("gq"))
        secondarySearches.push({ sheet: sheet.id, id: problem.id, link: problem.gfgLink });
    } catch { findings.push({ sheet: sheet.id, id: problem.id, reason: "Invalid secondary URL" }); }
  }
}
fs.writeFileSync("sheet-link-audit.json", JSON.stringify({
  scope: "Source-only URL structure and platform checks. Availability and problem identity require manual verification.",
  primaryOrInvalidFindings: findings,
  secondarySearchLinkCount: secondarySearches.length,
  secondarySearchExamples: secondarySearches.slice(0, 25),
}, null, 2) + "\n");
console.log(`${findings.length} primary/invalid findings; ${secondarySearches.length} secondary search links.`);
