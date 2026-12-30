// server/imageSearch.js — FREE WEB IMAGE LOOKUP VIA WIKIMEDIA COMMONS
const COMMONS_API_URL = "https://commons.wikimedia.org/w/api.php";
const USER_AGENT =
  "EDUAI-ContentStudio/1.0 (https://eduai-demo-7wdmh4j5r-mk-3bbe.vercel.app; support@eduai.local)";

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

export async function searchWebImages(query = "", { count = 3 } = {}) {
  const cleanQuery = String(query || "").trim();
  if (!cleanQuery) {
    return [];
  }

  const limit = Math.min(Math.max(Number(count) || 3, 1), 6);
  const params = new URLSearchParams({
    action: "query",
    format: "json",
    origin: "*",
    generator: "search",
    gsrnamespace: "6", // File namespace on Wikimedia Commons
    gsrsearch: cleanQuery,
    gsrlimit: String(limit * 2),
    prop: "imageinfo",
    iiprop: "url|extmetadata",
    iiurlwidth: "640"
  });

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 7000);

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

    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      console.error(`Wikimedia Commons search error (${res.status}):`, errText);
      return [];
    }

    const data = await res.json();
    const pagesObj = data?.query?.pages || {};
    const pages = Object.values(pagesObj).sort(
      (a, b) => (a?.index ?? 999) - (b?.index ?? 999)
    );

    const normalized = [];
    for (const page of pages) {
      const info = Array.isArray(page?.imageinfo) ? page.imageinfo[0] : null;
      const imageUrl = info?.thumburl || info?.url || "";
      const sourceUrl = info?.descriptionurl || "";
      const metaTitle =
        info?.extmetadata?.ObjectDescription?.value?.replace(/<[^>]+>/g, "").trim() ||
        cleanFileTitle(page?.title || cleanQuery);

      if (isValidHttpUrl(imageUrl)) {
        normalized.push({
          title: metaTitle.slice(0, 110) || cleanQuery,
          imageUrl: String(imageUrl).trim(),
          sourceUrl: isValidHttpUrl(sourceUrl) ? String(sourceUrl).trim() : "",
          sourceDomain: "Wikimedia Commons"
        });
      }

      if (normalized.length >= limit) break;
    }

    return normalized;
  } catch (err) {
    console.error("Wikimedia Commons image lookup failed:", err);
    return [];
  } finally {
    clearTimeout(timeoutId);
  }
}