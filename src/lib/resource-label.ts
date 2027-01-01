export function problemResourceLabel(link: string): string {
  try {
    const url = new URL(link);
    const host = url.hostname.toLowerCase();
    if (url.searchParams.has("q") || url.searchParams.has("search") || url.searchParams.has("gq")) return "Search resources";
    const platforms: [string, string][] = [
      ["leetcode.com", "LeetCode"], ["geeksforgeeks.org", "GeeksforGeeks"],
      ["hackerrank.com", "HackerRank"], ["codechef.com", "CodeChef"],
      ["codeforces.com", "Codeforces"], ["atcoder.jp", "AtCoder"],
    ];
    const match = platforms.find(([domain]) => host === domain || host.endsWith("." + domain));
    if (!match) return "Open resource";
    const isProblem = /\/problems?\//i.test(url.pathname);
    return `${match[1]} ${isProblem ? "Problem Page" : "Resource"}`;
  } catch { return "Open resource"; }
}
