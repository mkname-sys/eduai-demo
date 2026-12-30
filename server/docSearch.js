// server/docSearch.js — FREE DOCUMENT & REFERENCE SEARCH WITH AI RANKING
import OpenAI from "openai";

const WIKI_SEARCH_URL = "[https://en.wikipedia.org/w/rest.php/v1/search/title](https://en.wikipedia.org/w/rest.php/v1/search/title)";
const USER_AGENT =
  "EDUAI-ContentStudio/1.0 ([https://eduai-demo-gpwo9mb0x-mk-3bbe.vercel.app](https://eduai-demo-gpwo9mb0x-mk-3bbe.vercel.app); support@eduai.local)";
const MODEL = "meta-llama/llama-3.1-8b-instruct";

const ai = process.env.OPENROUTER_API_KEY
  ? new OpenAI({
      apiKey: process.env.OPENROUTER_API_KEY,
      baseURL: "[https://openrouter.ai/api/v1](https://openrouter.ai/api/v1)",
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

async function fetchWikipediaReferences(query, limit = 5) {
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

    return pages.map((p) => {
      const slug = encodeURIComponent(String(p?.key || p?.title || query).replace(/\s+/g, "_"));
      return {
        title: String(p?.title || query).trim(),
        summary:
          String(p?.description || p?.excerpt || "")
            .replace(/<[^>]+>/g, "")
            .trim() || "Educational reference entry",
        url: `https://en.wikipedia.org/wiki/${slug}`,
        sourceDomain: "Wikipedia Reference"
      };
    });
  } catch (err) {
    console.error("Wikipedia reference lookup error:", err);
    return [];
  } finally {
    clearTimeout(timeoutId);
  }
}

function buildReferenceSearchLinks(query) {
  const q = String(query || "").trim();
  const encoded = encodeURIComponent(q);
  const links = [
    {
      title: `Search Web References for "${q}"`,
      summary: "Open general web search results for syllabi, rubrics, and reference pages.",
      url: `https://duckduckgo.com/?q=${encoded}`,
      sourceDomain: "Web Search"
    }
  ];

  if (/\b(regents|nysed|new york state)\b/i.test(q)) {
    links.unshift({
      title: `NYSED / Regents Reference Search: "${q}"`,
      summary: "Search New York State Education Department and Regents exam/rubric resources.",
      url: `https://duckduckgo.com/?q=${encodeURIComponent(`site:nysed.gov ${q}`)}`,
      sourceDomain: "NYSED Search"
    });
  }

  return links;
}

export async function searchReferenceDocuments(
  query = "",
  { language = "English", count = 3 } = {}
) {
  const cleanQuery = String(query || "").trim();
  if (!cleanQuery) return [];

  const wikiItems = await fetchWikipediaReferences(cleanQuery, 5);
  const webLinks = buildReferenceSearchLinks(cleanQuery);
  const combined = [...wikiItems, ...webLinks];

  if (!ai || combined.length <= count) {
    return combined.slice(0, count);
  }

  try {
    const compact = combined.map((item, index) => ({
      index,
      title: item.title,
      summary: item.summary,
      source: item.sourceDomain
    }));

    const completion = await ai.chat.completions.create({
      model: MODEL,
      temperature: 0,
      messages: [
        {
          role: "system",
          content: `Select up to ${count} most helpful educational reference items for the teacher's query and language (${language}).
Reply ONLY with a JSON array of indices, e.g. [0, 1].`
        },
        {
          role: "user",
          content: JSON.stringify({ query: cleanQuery, language, items: compact })
        }
      ]
    });

    const indices = parseJsonArray(completion.choices?.[0]?.message?.content || "");
    if (Array.isArray(indices) && indices.length > 0) {
      const picked = [];
      for (const idx of indices) {
        if (typeof idx === "number" && idx >= 0 && idx < combined.length && !picked.includes(idx)) {
          picked.push(idx);
        }
        if (picked.length >= count) break;
      }
      if (picked.length > 0) {
        return picked.map((i) => combined[i]);
      }
    }
  } catch (err) {
    console.error("AI reference ranking fallback:", err);
  }

  return combined.slice(0, count);
}