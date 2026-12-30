// server/imageSearch.js — FREE IMAGE LOOKUP (OPENVERSE FIRST, WIKIMEDIA COMMONS FALLBACK)
const OPENVERSE_IMAGES_URL = "https://api.openverse.org/v1/images/";
const COMMONS_API_URL = "https://commons.wikimedia.org/w/api.php";
const USER_AGENT =
  "EDUAI-ContentStudio/1.0 (https://eduai-demo-gpwo9mb0x-mk-3bbe.vercel.app; support@eduai.local)";

function isValidHttpUrl(value = "") {
  try {
    const parsed = new URL(String(value).trim());
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

function cleanFileTitle(rawTitle = "") {
  return String(rawTitle)
    .replace(/^File:/i, "")
    .replace(/\.[^/.]+$/, "")
    .replace(/[_-]+/g, " ")
    .trim();
}

function looksOffLanguageOrMismatch(query = "", title = "") {
  const q = String(query || "").toLowerCase();
  const t = String(title || "").toLowerCase();

  // Reject non-Latin scripts (like Tamil, Devanagari, CJK, Arabic, Cyrillic) for English queries
  if (/[\u0400-\u04FF\u0590-\u08FF\u0900-\u0DFF\u0E00-\u0FFF\u1100-\u11FF\u2E80-\u9FFF\uAC00-\uD7AF]/.test(title)) {
    return true;
  }

  // Reject obvious "in <language>" or "vertikal" labels when user didn't ask for them
  if (/\b(in tamil|in hindi|in arabic|in spanish|in french|in german|vertikal)\b/i.test(t)) {
    return true;
  }

  // If user specifically asked for "plant cell", skip items that explicitly say "animal cell" without "plant"
  if (/\bplant\b/.test(q) && /\banimal cell\b/.test(t) && !/\bplant\b/.test(t)) {
    return true;
  }

  return false;
}

function scoreMatch(query = "", title = "") {
  const words = String(query || "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 2 && !["diagram", "image", "photo", "picture", "map"].includes(w));

  if (words.length === 0) return 1;
  const hay = String(title || "").toLowerCase();
  return words.reduce((acc, w) => acc + (hay.includes(w) ? 1 : 0), 0);
}

async function searchOpenverse(query, limit) {
  const params = new URLSearchParams({
    q: query,
    page: "1",
    page_size: String(limit * 3)
  });

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 6500);

  try {
    const res = await fetch(`${OPENVERSE_IMAGES_URL}?${params.toString()}`, {
      method: "GET",
      headers: {
        Accept: "application/json",
        "User-Agent": USER_AGENT
      },
      signal: controller.signal
    });

    if (!res.ok) return [];

    const data = await res.json();
    const results = Array.isArray(data?.results) ? data.results : [];
    const mapped = [];

    for (const item of results) {
      const imageUrl = item?.thumbnail || item?.url || "";
      const sourceUrl = item?.foreign_landing_url || item?.url || "";
      const titleText = String(item?.title || query).trim().slice(0, 110) || query;

      if (!isValidHttpUrl(imageUrl)) continue;
      if (looksOffLanguageOrMismatch(query, titleText)) continue;

      const licenseText = item?.license
        ? `${String(item.license).toUpperCase()}${
            item.license_version ? ` ${item.license_version}` : ""
          }`
        : "";
      const providerLabel = item?.source
        ? `${String(item.source)}${licenseText ? ` (${licenseText})` : ""}`
        : licenseText
        ? `Openverse (${licenseText})`
        : "Openverse";

      mapped.push({
        title: titleText,
        imageUrl: String(imageUrl).trim(),
        sourceUrl: isValidHttpUrl(sourceUrl) ? String(sourceUrl).trim() : "",
        sourceDomain: providerLabel,
        _score: scoreMatch(query, titleText)
      });
    }

    mapped.sort((a, b) => b._score - a._score);
    return mapped.slice(0, limit).map(({ _score, ...rest }) => rest);
  } catch (err) {
    console.error("Openverse image lookup error:", err);
    return [];
  } finally {
    clearTimeout(timeoutId);
  }
}

async function searchWikimediaCommons(query, limit) {
  const params = new URLSearchParams({
    action: "query",
    format: "json",
    origin: "*",
    generator: "search",
    gsrnamespace: "6",
    gsrsearch: query,
    gsrlimit: String(limit * 4),
    prop: "imageinfo",
    iiprop: "url|extmetadata",
    iiurlwidth: "640"
  });

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 6500);

  try {
    const res = await fetch(`${COMMONS_API_URL}?${params.toString()}`, {
      method: "GET",
      headers: {
        Accept: "application/json",
        "User-Agent": USER_AGENT,
        "Api-User-Agent": USER_AGENT
      },
      signal: controller.signal
    });

    if (!res.ok) return [];

    const data = await res.json();
    const pagesObj = data?.query?.pages || {};
    const pages = Object.values(pagesObj).sort(
      (a, b) => (a?.index ?? 999) - (b?.index ?? 999)
    );

    const mapped = [];
    for (const page of pages) {
      const info = Array.isArray(page?.imageinfo) ? page.imageinfo[0] : null;
      const imageUrl = info?.thumburl || info?.url || "";
      const sourceUrl = info?.descriptionurl || "";
      const rawDesc =
        info?.extmetadata?.ObjectDescription?.value?.replace(/<[^>]+>/g, "").trim() ||
        cleanFileTitle(page?.title || query);
      const titleText = rawDesc.slice(0, 110) || query;

      if (!isValidHttpUrl(imageUrl)) continue;
      if (looksOffLanguageOrMismatch(query, titleText)) continue;

      mapped.push({
        title: titleText,
        imageUrl: String(imageUrl).trim(),
        sourceUrl: isValidHttpUrl(sourceUrl) ? String(sourceUrl).trim() : "",
        sourceDomain: "Wikimedia Commons",
        _score: scoreMatch(query, titleText)
      });
    }

    mapped.sort((a, b) => b._score - a._score);
    return mapped.slice(0, limit).map(({ _score, ...rest }) => rest);
  } catch (err) {
    console.error("Wikimedia Commons image lookup error:", err);
    return [];
  } finally {
    clearTimeout(timeoutId);
  }
}

export async function searchWebImages(query = "", { count = 3 } = {}) {
  const cleanQuery = String(query || "").trim();
  if (!cleanQuery) return [];

  const limit = Math.min(Math.max(Number(count) || 3, 1), 6);
  const openverseMatches = await searchOpenverse(cleanQuery, limit);
  if (openverseMatches.length > 0) {
    return openverseMatches;
  }

  return searchWikimediaCommons(cleanQuery, limit);
}