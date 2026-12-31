// server/docSearch.js — FREE DOCUMENT & REFERENCE SEARCH (REAL SUMMARIES ONLY)
import OpenAI from "openai";

const WIKI_SEARCH_URL = "https://en.wikipedia.org/w/rest.php/v1/search/title";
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

async function fetchWikipediaReferences(query, limit = 6) {
  const params = new URLSearchParams({
    q: query,
    limit: String(limit)
  });

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 6000);

  try {
    const res = await fetch(`${WIKI_SEARCH_URL}?${params.toString()}`, {
      method: "GET",
      headers: {
        Accept: "application/json",
        "User-Agent": USER_AGENT
      },
      signal: controller.signal
    });

    if (!res.ok) return [];
    const data = await res.json();
    const pages = Array.isArray(data?.pages) ? data.pages : [];

    return pages
      .map((p) => {
        const slug = encodeURIComponent(
          String(p?.key || p?.title || query).replace(/\s+/g, "_")
        );
        const summary = String(p?.description || p?.excerpt || "")
          .replace(/<[^>]+>/g, "")
          .trim();

        return {
          title: String(p?.title || query).trim(),
          summary: summary || "Reference overview entry.",
          url: `[https://en.wikipedia.org/wiki/$](https://en.wikipedia.org/wiki/$){slug}`,
          sourceDomain: "Wikipedia"
        };
      })
      .filter((item) => Boolean(item.title && item.url));
  } catch (err) {
    console.error("Wikipedia reference lookup error:", err);
    return [];
  } finally {
    clearTimeout(timeoutId);
  }
}

export async function searchReferenceDocuments(
  query = "",
  { language = "English", count = 3 } = {}
) {
  const cleanQuery = String(query || "").trim();
  if (!cleanQuery) return [];

  // Strip filler like "reference" or "rubric" when querying Wikipedia so real topic articles match
  const wikiQuery =
    cleanQuery
      .replace(/\b(reference|references|sources|document|documents|pdf)\b/gi, " ")
      .replace(/\s+/g, " ")
      .trim() || cleanQuery;

  const wikiItems = await fetchWikipediaReferences(wikiQuery, 6);
  if (wikiItems.length === 0) {
    // Return empty so aiEngine triggers the clean custom-draft fallback instead of a web-search link
    return [];
  }

  if (!ai || wikiItems.length <= count) {
    return wikiItems.slice(0, count);
  }

  try {
    const compact = wikiItems.map((item, index) => ({
      index,
      title: item.title,
      summary: item.summary
    }));

    const completion = await ai.chat.completions.create({
      model: MODEL,
      temperature: 0,
      messages: [
        {
          role: "system",
          content: `Select up to ${count} genuinely relevant educational reference entries for the teacher's query and language (${language}).
If NONE match the actual topic, return [].
Reply ONLY with a JSON array of indices, e.g. [0, 1].`
        },
        {
          role: "user",
          content: JSON.stringify({ query: cleanQuery, language, items: compact })
        }
      ]
    });

    const indices = parseJsonArray(completion.choices?.[0]?.message?.content || "");
    if (Array.isArray(indices)) {
      const picked = [];
      for (const idx of indices) {
        if (
          typeof idx === "number" &&
          idx >= 0 &&
          idx < wikiItems.length &&
          !picked.includes(idx)
        ) {
          picked.push(idx);
        }
        if (picked.length >= count) break;
      }
      return picked.map((i) => wikiItems[i]);
    }
  } catch (err) {
    console.error("AI reference ranking fallback:", err);
  }

  return wikiItems.slice(0, count);
}