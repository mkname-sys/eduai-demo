function isObviousLanguageOrMismatch(query = "", title = "", language = "English") {
  const q = String(query || "").toLowerCase();
  const t = String(title || "").toLowerCase();
  const lang = String(language || "English").toLowerCase();

  if (lang === "english") {
    // Reject non-Latin scripts (Armenian, Tamil, Cyrillic, CJK, Arabic, Devanagari, etc.)
    if (
      /[\u0400-\u058F\u0590-\u08FF\u0900-\u0DFF\u0E00-\u0FFF\u1100-\u11FF\u2E80-\u9FFF\uAC00-\uD7AF]/.test(
        title
      )
    ) {
      return true;
    }

    // Reject standalone non-English language tags and common foreign diagram labels
    if (
      /\b(tamil|armenian|hindi|arabic|spanish|french|german|russian|portuguese|vertikal|esquema|schema|\(hy\)|\(ta\)|\(ru\)|\(es\)|\(fr\)|\(de\))\b/i.test(
        t
      )
    ) {
      return true;
    }
  }

  // Reject animal/vertebrate cell diagrams when plant cell was specifically requested
  if (
    /\bplant\b/.test(q) &&
    /\b(animal cell|vertebrate cell)\b/.test(t) &&
    !/\bplant\b/.test(t)
  ) {
    return true;
  }

  return false;
}

async function filterCandidatesWithAI(
  candidates,
  query,
  language = "English",
  limit = 2
) {
  const preFiltered = candidates.filter(
    (c) => !isObviousLanguageOrMismatch(query, c.title, language)
  );
  // Do NOT fall back to rejected off-language/mismatched items
  if (preFiltered.length === 0) return [];
  if (!ai) return preFiltered.slice(0, limit);

  try {
    const compactList = preFiltered.slice(0, 8).map((item, index) => ({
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
Pick ONLY candidate indices that clearly match the topic and language (${language}).
Reject non-English diagrams, unrelated organisms, or poor matches.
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
        if (
          typeof idx === "number" &&
          idx >= 0 &&
          idx < compactList.length &&
          !picked.includes(idx)
        ) {
          picked.push(idx);
        }
        if (picked.length >= limit) break;
      }
      return picked.map((i) => preFiltered[i]);
    }
  } catch (err) {
    console.error("AI image candidate review fallback:", err);
  }

  return preFiltered.slice(0, limit);
}