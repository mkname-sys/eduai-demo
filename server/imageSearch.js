// server/imageSearch.js — FREE IMAGE LOOKUP WITH AI CANDIDATE FILTERING
import OpenAI from "openai";

const OPENVERSE_IMAGES_URL = "https://api.openverse.org/v1/images/";
const COMMONS_API_URL = "https://commons.wikimedia.org/w/api.php";
const USER_AGENT =
  "EDUAI-ContentStudio/1.0 (https://eduai-demo-gpwo9mb0x-mk-3bbe.vercel.app; support@eduai.local)";
const MODEL = "meta-llama/llama-3.1-8b-instruct";

const ai = process.env.OPENROUTER_API_KEY
  ? new OpenAI({
      apiKey: process.env.OPENROUTER_API_KEY,
      baseURL: "https://openrouter.ai/api/v1",
      defaultHeaders: {
        "HTTP-Referer": "http://localhost:3001",
        "X-Title": "EDUAI Platform"
      }
    })
  : null;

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

function parseJsonArray(rawText = "") {
  const cleaned = String(rawText)
    .trim()
    .replace(/^```json/, "")
    .replace(/^```/, "")
    .replace(/```$/, "")
    .trim();
  const start = cleaned.indexOf("[");
  const end = cleaned.lastIndexOf("]");
  if (start === -1 || end === -1) return null;
  return JSON.parse(cleaned.slice(start, end + 1));
}

function isObviousScriptMismatch(language = "English", text = "") {
  const lang = String(language || "English").toLowerCase();
  if (lang !== "english") return false;
  // Reject non-Latin scripts when English is requested
  return /[\u0400-\u058F\u0590-\u08FF\u0900-\u0DFF\u0E00-\u0FFF\u1100-\u11FF\u2E80-\u9FFF\uAC00-\uD7AF]/.test(
    String(text || "")
  );
}

async function fetchOpenverseCandidates(query, count = 8) {
  const params = new URLSearchParams({
    q: query,
    page: "1",
    page_size: String(count)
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

    return results
      .map((item) => {
        const imageUrl = item?.thumbnail || item?.url || "";
        const sourceUrl = item?.foreign_landing_url || item?.url || "";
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

        return {
          title: String(item?.title || query).trim().slice(0, 120) || query,
          imageUrl: String(imageUrl).trim(),
          sourceUrl: isValidHttpUrl(sourceUrl) ? String(sourceUrl).trim() : "",
          sourceDomain: providerLabel
        };
      })
      .filter((item) => isValidHttpUrl(item.imageUrl));
  } catch (err) {
    console.error("Openverse image lookup error:", err);
    return [];
  } finally {
    clearTimeout(timeoutId);
  }
}

async function fetchWikimediaCandidates(query, count = 10) {
  const params = new URLSearchParams({
    action: "query",
    format: "json",
    origin: "*",
    generator: "search",
    gsrnamespace: "6",
    gsrsearch: query,
    gsrlimit: String(count),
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

    const candidates = [];
    for (const page of pages) {
      const info = Array.isArray(page?.imageinfo) ? page.imageinfo[0] : null;
      const imageUrl = info?.thumburl || info?.url || "";
      const sourceUrl = info?.descriptionurl || "";
      const rawDesc =
        info?.extmetadata?.ObjectDescription?.value?.replace(/<[^>]+>/g, "").trim() ||
        cleanFileTitle(page?.title || query);
      const titleText = rawDesc.slice(0, 120) || query;

      if (isValidHttpUrl(imageUrl)) {
        candidates.push({
          title: titleText,
          imageUrl: String(imageUrl).trim(),
          sourceUrl: isValidHttpUrl(sourceUrl) ? String(sourceUrl).trim() : "",
          sourceDomain: "Wikimedia Commons"
        });
      }
    }
    return candidates;
  } catch (err) {
    console.error("Wikimedia Commons image lookup error:", err);
    return [];
  } finally {
    clearTimeout(timeoutId);
  }
}

async function filterCandidatesWithAI(
  candidates,
  query,
  language = "English",
  limit = 2
) {
  const scriptFiltered = candidates.filter(
    (c) => !isObviousScriptMismatch(language, c.title)
  );
  const pool = scriptFiltered.length > 0 ? scriptFiltered : candidates;
  if (!ai || pool.length === 0) {
    return pool.slice(0, limit);
  }

  try {
    const compactList = pool.slice(0, 8).map((item, index) => ({
      index,
      title: item.title,
      source: item.sourceDomain
    }));

    const completion = await ai.chat.completions.create({
      model: MODEL,
      temperature: 0,
      messages: [
        {
          role: "system",
          content: `You are an educational image relevance and language reviewer.
Given the teacher's desired topic and language, pick ONLY candidate indices that match the topic and language (for example, reject non-English diagrams, "vertikal" labels when English is requested, or unrelated organisms like animal/vertebrate cells when plant cell is requested).
If NO candidate is a good match, return [].
Reply ONLY with a JSON array of up to ${limit} best indices, e.g. [0, 2].`
        },
        {
          role: "user",
          content: JSON.stringify({
            query,
            language,
            candidates: compactList
          })
        }
      ]
    });

    const chosenIndices = parseJsonArray(completion.choices?.[0]?.message?.content || "");
    if (Array.isArray(chosenIndices)) {
      const picked = [];
      for (const idx of chosenIndices) {
        if (typeof idx === "number" && idx >= 0 && idx < compactList.length && !picked.includes(idx)) {
          picked.push(idx);
        }
        if (picked.length >= limit) break;
      }
      // If AI explicitly returns [], respect that there is no trustworthy match
      return picked.map((i) => pool[i]);
    }
  } catch (err) {
    console.error("AI image candidate review fallback:", err);
  }

  return pool.slice(0, limit);
}

export async function searchWebImages(
  query = "",
  { count = 2, language = "English" } = {}
) {
  const cleanQuery = String(query || "").trim();
  if (!cleanQuery) return [];

  const limit = Math.min(Math.max(Number(count) || 2, 1), 4);
  const openverseCandidates = await fetchOpenverseCandidates(cleanQuery, 8);
  const filteredOpenverse = await filterCandidatesWithAI(
    openverseCandidates,
    cleanQuery,
    language,
    limit
  );
  if (filteredOpenverse.length > 0) {
    return filteredOpenverse;
  }

  const commonsCandidates = await fetchWikimediaCandidates(cleanQuery, 10);
  return filterCandidatesWithAI(commonsCandidates, cleanQuery, language, limit);
}