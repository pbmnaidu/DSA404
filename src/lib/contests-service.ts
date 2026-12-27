import { getAdminDb } from "@/integrations/firebase/admin.server";

export interface Contest {
  id: string;
  platform: "Codeforces" | "CodeChef" | "LeetCode" | "HackerRank" | "HackerEarth";
  title: string;
  startMs: number;
  durationMs: number;
  url: string;
}

const CF_NON_CP_REGEX = /training|marathon|onsite|hiring\s*test|welcome\s*round/i;

export const CONTEST_RETENTION_MS = 7 * 24 * 60 * 60 * 1000; // 1 week retention window

interface ContestsMemoryCache {
  date: string; // YYYY-MM-DD
  fetchedAtMs: number;
  contests: Contest[];
}

let serverMemoryCache: ContestsMemoryCache | null = null;

/**
 * Converts an arbitrary contest identifier into a safe Firestore document ID:
 * no slashes, no whitespace, no control chars, no reserved "." / ".." / "__*__".
 */
export function sanitizeFirestoreDocId(raw: string): string {
  const cleaned = String(raw ?? "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 120);
  if (!cleaned || cleaned === "meta") return "";
  return cleaned;
}

// ─── Strict Contest Validation ────────────────────────────────────────────────
export function validateContest(c: any): Contest | null {
  if (!c || typeof c !== "object") return null;

  const validPlatforms = ["Codeforces", "CodeChef", "LeetCode", "HackerRank", "HackerEarth"];
  if (!c.platform || !validPlatforms.includes(c.platform)) return null;

  const title = typeof c.title === "string" ? c.title.trim() : "";
  if (!title) return null;

  const id = typeof c.id === "string" ? sanitizeFirestoreDocId(c.id) : "";
  if (!id) return null;

  const startMs = Number(c.startMs);
  if (!Number.isFinite(startMs) || startMs <= 0) return null;

  const durationMs = Number(c.durationMs);
  if (!Number.isFinite(durationMs) || durationMs <= 0) return null;

  const url = typeof c.url === "string" ? c.url.trim() : "";
  if (!url || (!url.startsWith("http://") && !url.startsWith("https://"))) return null;

  return {
    id,
    platform: c.platform as Contest["platform"],
    title,
    startMs,
    durationMs,
    url,
  };
}

// ─── CodeChef Fetcher ──────────────────────────────────────────────────────────
export async function fetchCodeChef(): Promise<Contest[]> {
  try {
    const res = await fetch("https://www.codechef.com/api/list/contests/all", {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
        "Accept": "application/json",
      },
      cache: "no-store",
      signal: AbortSignal.timeout(6000),
    });

    if (!res.ok) return [];
    const json = await res.json();
    const now = Date.now();
    const windowMs = CONTEST_RETENTION_MS;

    const present = Array.isArray(json.present_contests) ? json.present_contests : [];
    const future = Array.isArray(json.future_contests) ? json.future_contests : [];
    const past = Array.isArray(json.past_contests) ? json.past_contests : [];

    const rawList = [...present, ...future, ...past];

    return rawList
      .filter((c: any) => {
        const startIso = c?.contest_start_date_iso || c?.contest_start_date;
        if (!startIso) return false;
        const startMs = new Date(startIso).getTime();
        if (!Number.isFinite(startMs)) return false;
        return startMs > now || (now - startMs < windowMs);
      })
      .map((c: any) => {
        const startMs = new Date(c.contest_start_date_iso || c.contest_start_date).getTime();
        const endMs = new Date(c.contest_end_date_iso || c.contest_end_date).getTime();
        const parsedDur = parseInt(String(c.contest_duration || "120"), 10);
        const fallbackDuration = (Number.isFinite(parsedDur) && parsedDur > 0 ? parsedDur : 120) * 60 * 1000;
        const durationMs = (Number.isFinite(endMs) && endMs > startMs) ? (endMs - startMs) : fallbackDuration;
        const code = typeof c.contest_code === "string" ? c.contest_code.trim() : "";

        return {
          id: sanitizeFirestoreDocId(`cc-${code || c.contest_name || startMs}`),
          platform: "CodeChef" as const,
          title: c.contest_name,
          startMs,
          durationMs,
          url: code ? `https://www.codechef.com/${encodeURIComponent(code)}` : "https://www.codechef.com/contests",
        };
      });
  } catch (e: any) {
    if (e?.name === "TimeoutError" || e?.code === 23) {
      console.warn("CodeChef API timed out, skipping CodeChef contests fetch.");
    } else {
      console.warn("CodeChef fetch warning:", e?.message ?? e);
    }
    return [];
  }
}

// ─── Codeforces Fetcher ────────────────────────────────────────────────────────
export async function fetchCodeforces(): Promise<Contest[]> {
  try {
    const res = await fetch("https://codeforces.com/api/contest.list?gym=false", {
      cache: "no-store",
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) return [];
    const json = await res.json();
    if (json.status !== "OK") return [];

    const now = Date.now();
    const windowMs = CONTEST_RETENTION_MS;

    return (json.result as any[])
      .filter((c: any) => {
        if (!c || typeof c.startTimeSeconds !== "number" || !Number.isFinite(c.startTimeSeconds)) return false;
        if (typeof c.durationSeconds !== "number" || !Number.isFinite(c.durationSeconds) || c.durationSeconds <= 0) return false;
        const startMs = c.startTimeSeconds * 1000;
        const inWindow = c.phase !== "FINISHED" || (now - startMs < windowMs);
        const isCoreCp = !CF_NON_CP_REGEX.test(c.name || "");
        return inWindow && isCoreCp;
      })
      .map((c: any) => ({
        id: sanitizeFirestoreDocId(`cf-${c.id}`),
        platform: "Codeforces" as const,
        title: c.name,
        startMs: c.startTimeSeconds * 1000,
        durationMs: c.durationSeconds * 1000,
        url: `https://codeforces.com/contest/${c.id}`,
      }));
  } catch (e) {
    console.error("Codeforces fetch error:", e);
    return [];
  }
}

// ─── LeetCode Fetcher (Weekly / Biweekly) ──────────────────────────────────────
// Note: No fabricated/estimated fallback contests are generated. If LeetCode's
// GraphQL API fails or returns empty, [] is returned so Firestore retains the
// last verified contest records.
export async function fetchLeetCode(): Promise<Contest[]> {
  try {
    const res = await fetch("https://leetcode.com/graphql", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
      },
      body: JSON.stringify({
        query: `{
          topTwoContests {
            title
            titleSlug
            startTime
            duration
          }
          pastContests(pageNo: 1, numPerPage: 12) {
            data {
              title
              titleSlug
              startTime
              duration
            }
          }
        }`,
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) {
      console.warn(`LeetCode GraphQL returned HTTP ${res.status}`);
      return [];
    }
    const json = await res.json();
    const upcoming: any[] = Array.isArray(json?.data?.topTwoContests) ? json.data.topTwoContests : [];
    const past: any[] = Array.isArray(json?.data?.pastContests?.data) ? json.data.pastContests.data : [];
    const all = [...upcoming, ...past];

    if (!all.length) return [];

    return all
      .filter((c: any) => c && typeof c.startTime === "number" && Number.isFinite(c.startTime) && c.titleSlug)
      .map((c: any) => ({
        id: sanitizeFirestoreDocId(`lc-${c.titleSlug}`),
        platform: "LeetCode" as const,
        title: c.title,
        startMs: c.startTime * 1000,
        durationMs: (Number(c.duration) > 0 ? Number(c.duration) : 5400) * 1000,
        url: `https://leetcode.com/contest/${encodeURIComponent(c.titleSlug)}`,
      }));
  } catch (e: any) {
    console.warn("LeetCode fetch warning:", e?.message ?? e);
    return [];
  }
}

// ─── HackerRank Fetcher ────────────────────────────────────────────────────────
export async function fetchHackerRank(): Promise<Contest[]> {
  try {
    const res = await fetch("https://www.hackerrank.com/rest/contests/upcoming?offset=0&limit=20", {
      cache: "no-store",
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) return [];
    const json = await res.json();
    const models: any[] = Array.isArray(json?.models) ? json.models : [];
    const now = Date.now();
    const windowMs = 14 * 24 * 60 * 60 * 1000;

    return models
      .filter((c: any) => {
        if (!c) return false;
        const rawStart = c.epoch_starttime ?? (c.get_starttimeiso ? new Date(c.get_starttimeiso).getTime() / 1000 : NaN);
        const startMs = Number(rawStart) * 1000;
        return Number.isFinite(startMs) && startMs > 0 && (startMs > now || now - startMs < windowMs);
      })
      .map((c: any) => {
        const rawStart = c.epoch_starttime ?? (c.get_starttimeiso ? new Date(c.get_starttimeiso).getTime() / 1000 : NaN);
        const rawEnd = c.epoch_endtime ?? (c.get_endtimeiso ? new Date(c.get_endtimeiso).getTime() / 1000 : NaN);
        const startMs = Number(rawStart) * 1000;
        const endMs = Number(rawEnd) * 1000;
        const durationMs = (Number.isFinite(endMs) && endMs > startMs) ? (endMs - startMs) : 7200000;
        const slug = typeof c.slug === "string" ? c.slug.trim() : "";

        return {
          id: sanitizeFirestoreDocId(`hr-${slug || c.id || c.name}`),
          platform: "HackerRank" as const,
          title: c.name,
          startMs,
          durationMs,
          url: slug ? `https://www.hackerrank.com/contests/${encodeURIComponent(slug)}` : "https://www.hackerrank.com/contests",
        };
      });
  } catch (e) {
    console.error("HackerRank fetch error:", e);
    return [];
  }
}

// ─── HackerEarth Fetcher ───────────────────────────────────────────────────────
export async function fetchHackerEarth(): Promise<Contest[]> {
  try {
    const res = await fetch("https://www.hackerearth.com/chrome-extension/events/", {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
        "Accept": "application/json",
      },
      cache: "no-store",
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) return [];
    const json = await res.json();
    const data: any[] = Array.isArray(json?.response) ? json.response : (Array.isArray(json) ? json : []);
    const now = Date.now();
    const windowMs = 14 * 24 * 60 * 60 * 1000;

    return data
      .filter((c: any) => {
        if (!c) return false;
        const rawStart = c.start_utc_tz || c.start_timestamp || c.start_time;
        if (!rawStart) return false;
        const startMs = new Date(rawStart).getTime();
        return Number.isFinite(startMs) && startMs > 0 && (startMs > now || now - startMs < windowMs);
      })
      .map((c: any) => {
        const startMs = new Date(c.start_utc_tz || c.start_timestamp || c.start_time).getTime();
        const rawEnd = c.end_utc_tz || c.end_timestamp || c.end_time;
        const endMs = rawEnd ? new Date(rawEnd).getTime() : NaN;
        const durationMs = (Number.isFinite(endMs) && endMs > startMs) ? (endMs - startMs) : 7200000;
        const title = c.title || c.name || "HackerEarth Challenge";

        return {
          id: sanitizeFirestoreDocId(`he-${c.id || title}`),
          platform: "HackerEarth" as const,
          title,
          startMs,
          durationMs,
          url: c.url || c.challenge_type_url || `https://www.hackerearth.com/challenges/`,
        };
      });
  } catch (e) {
    console.error("HackerEarth fetch error:", e);
    return [];
  }
}

export function dedupContests(contests: Contest[]): Contest[] {
  const seen = new Set<string>();
  const titleSeen = new Set<string>();
  return contests.filter((c) => {
    const titleKey = `${c.platform}-${c.title.toLowerCase().trim()}`;
    if (seen.has(c.id) || titleSeen.has(titleKey)) return false;
    seen.add(c.id);
    titleSeen.add(titleKey);
    return true;
  });
}

// ─── Backend Sync & Firestore Persistence ──────────────────────────────────────
export async function syncContestsToFirestore(): Promise<Contest[]> {
  try {
    const results = await Promise.allSettled([
      fetchCodeChef(),
      fetchCodeforces(),
      fetchLeetCode(),
      fetchHackerRank(),
      fetchHackerEarth(),
    ]);

    const rawAll = results.flatMap((r) => (r.status === "fulfilled" ? r.value : []));
    const validated = rawAll.map(validateContest).filter((c): c is Contest => c !== null);
    const sorted = dedupContests(validated).sort((a, b) => a.startMs - b.startMs);

    if (sorted.length > 0) {
      try {
        const db = getAdminDb();
        const batchSize = 400;
        const nowIso = new Date().toISOString();
        const todayIso = nowIso.slice(0, 10);

        // 1. Save fresh contests to DB
        for (let i = 0; i < sorted.length; i += batchSize) {
          const batch = db.batch();
          const chunk = sorted.slice(i, i + batchSize);
          for (const contest of chunk) {
            const docRef = db.collection("contests").doc(contest.id);
            batch.set(docRef, { ...contest, updatedAt: nowIso }, { merge: true });
          }
          await batch.commit();
        }

        // 2. Prune & remove contests older than 1 week from DB
        try {
          const allDocsSnap = await db.collection("contests").get();
          const nowMs = Date.now();
          const expiredDocRefs: FirebaseFirestore.DocumentReference[] = [];

          for (const doc of allDocsSnap.docs) {
            if (doc.id === "meta") continue;
            const data = doc.data();
            const startMs = Number(data.startMs) || 0;
            const durationMs = Number(data.durationMs) || 0;
            const endMs = startMs + durationMs;
            // If ended more than 1 week ago, remove from DB
            if (endMs > 0 && endMs < nowMs - CONTEST_RETENTION_MS) {
              expiredDocRefs.push(doc.ref);
            }
          }

          if (expiredDocRefs.length > 0) {
            console.info(`[contests-service] Removing ${expiredDocRefs.length} contests older than 1 week from DB...`);
            for (let i = 0; i < expiredDocRefs.length; i += batchSize) {
              const delBatch = db.batch();
              const chunk = expiredDocRefs.slice(i, i + batchSize);
              for (const ref of chunk) {
                delBatch.delete(ref);
              }
              await delBatch.commit().catch(() => {});
            }
          }
        } catch (pruneErr) {
          console.warn("[contests-service] Contests 1-week pruning warning:", pruneErr);
        }

        // 3. Record lastFetchedDate for starting day tracking
        await db.doc("contests/meta").set(
          {
            lastFetchedDate: todayIso,
            lastFetchedAt: nowIso,
            count: sorted.length,
          },
          { merge: true }
        ).catch(() => {});
      } catch (adminErr) {
        console.warn("[contests-service] Warning: Admin Firestore sync bypassed, returning fetched contests directly:", adminErr);
      }
    }

    return sorted;
  } catch (err) {
    console.error("[contests-service] Error syncing contests to Firestore:", err);
    return [];
  }
}

/**
 * Fetches contests only once at the starting day and stores them in DB.
 * If already fetched today, loads immediately from fast memory cache or DB.
 */
export async function syncContestsIfNeeded(force: boolean = false): Promise<Contest[]> {
  const todayIso = new Date().toISOString().slice(0, 10);
  const nowMs = Date.now();

  // 1. In-memory cache hit for today (0ms response time)
  if (!force && serverMemoryCache && serverMemoryCache.date === todayIso && serverMemoryCache.contests.length > 0) {
    return serverMemoryCache.contests;
  }

  try {
    const db = getAdminDb();
    const metaSnap = await db.doc("contests/meta").get();

    // 2. If DB was already synced on this starting day, return from Firestore
    if (!force && metaSnap.exists) {
      const meta = metaSnap.data();
      if (meta?.lastFetchedDate === todayIso && (meta?.count ?? 0) > 0) {
        const stored = await getContestsFromFirestore();
        if (stored.length > 0) {
          serverMemoryCache = {
            date: todayIso,
            fetchedAtMs: nowMs,
            contests: stored,
          };
          return stored;
        }
      }
    }
  } catch (err) {
    console.warn("[contests-service] Failed reading contests meta:", err);
  }

  // 3. First fetch of starting day or DB empty: fetch external platforms & save to DB
  console.info(`[contests-service] Fetching contests on starting day (${todayIso}) and saving to DB...`);
  const fresh = await syncContestsToFirestore();
  if (fresh.length > 0) {
    serverMemoryCache = {
      date: todayIso,
      fetchedAtMs: nowMs,
      contests: fresh,
    };
    return fresh;
  }

  // Fallback to previously stored Firestore contests or stale memory cache rather than blanking the UI
  const storedFallback = await getContestsFromFirestore();
  if (storedFallback.length > 0) {
    return storedFallback;
  }
  return serverMemoryCache?.contests ?? [];
}

export async function getContestsFromFirestore(): Promise<Contest[]> {
  try {
    const db = getAdminDb();
    const snap = await db.collection("contests").get();
    if (snap.empty) return [];

    const now = Date.now();
    const list: Contest[] = [];
    const expiredDocRefs: FirebaseFirestore.DocumentReference[] = [];

    for (const docSnap of snap.docs) {
      if (docSnap.id === "meta") continue;
      const data = docSnap.data();
      const valid = validateContest(data);
      if (valid) {
        const endMs = valid.startMs + valid.durationMs;
        if (endMs >= now - CONTEST_RETENTION_MS) {
          list.push(valid);
        } else {
          expiredDocRefs.push(docSnap.ref);
        }
      } else {
        expiredDocRefs.push(docSnap.ref);
      }
    }

    // Auto-remove any expired contests (> 1 week) in background
    if (expiredDocRefs.length > 0) {
      (async () => {
        try {
          const batch = db.batch();
          for (const ref of expiredDocRefs.slice(0, 400)) {
            batch.delete(ref);
          }
          await batch.commit();
        } catch { }
      })();
    }

    return dedupContests(list).sort((a, b) => a.startMs - b.startMs);
  } catch (err) {
    console.error("[contests-service] Firestore read error:", err);
    return [];
  }
}
