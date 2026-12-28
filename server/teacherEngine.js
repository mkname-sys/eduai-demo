// server/teacherEngine.js — CLASS-AWARE BEHAVIOR ENGINE
import OpenAI from "openai";
import admin from "firebase-admin";
import { logAIActivity } from "./logAIActivity.js";

const ai = new OpenAI({
  apiKey: process.env.OPENROUTER_API_KEY,
  baseURL: "https://openrouter.ai/api/v1",
  defaultHeaders: {
    "HTTP-Referer": "http://localhost:3001",
    "X-Title": "EDUAI Platform"
  }
});

const INTERPRET_MODEL =
  process.env.OPENROUTER_INTERPRET_MODEL || "meta-llama/llama-3.1-8b-instruct";

const defaultSettings = {
  tone: "friendly",
  strictness: "medium",
  teachingStyle: "step-by-step",
  simplicity: "high-school",
  blockedTopics: [],
  customRules: []
};

const ENUM_MAPS = {
  tone: { friendly: "friendly", strict: "strict", neutral: "neutral" },
  strictness: { low: "low", medium: "medium", high: "high" },
  simplicity: {
    elementary: "elementary",
    "middle-school": "middle-school",
    "high-school": "high-school"
  },
  teachingStyle: {
    "step-by-step": "step-by-step",
    socratic: "socratic",
    lecture: "lecture"
  }
};

const TOPIC_ALIASES = {
  maths: "math",
  mathematics: "math",
  "us history": "u.s. history",
  "u.s history": "u.s. history",
  "american history": "u.s. history"
};

function cleanExtractedTopic(raw = "") {
  return String(raw)
    .toLowerCase()
    .replace(/\b(please|thank you|thanks|ty|for me|right now|today|in my class|in this class|for students|topic|topics)\b/gi, " ")
    .replace(/[^a-z0-9.\s-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function normalizeTopicLabel(raw = "") {
  const cleaned = cleanExtractedTopic(raw);
  return TOPIC_ALIASES[cleaned] || cleaned;
}

function validateEnumFields(updates = {}) {
  const valid = {};
  for (const [field, map] of Object.entries(ENUM_MAPS)) {
    const val = updates[field];
    if (val && map[String(val).toLowerCase()]) {
      valid[field] = map[String(val).toLowerCase()];
    }
  }
  return valid;
}

function sanitizeList(list = []) {
  if (!Array.isArray(list)) return [];
  return [
    ...new Set(
      list
        .filter((item) => typeof item === "string")
        .map((item) => normalizeTopicLabel(item))
        .filter((item) => item.length > 1)
    )
  ];
}

function keywordInterpret(message = "") {
  const lower = message.toLowerCase().trim();
  const result = {
    resetAll: false,
    clearBlockedTopics: false,
    clearCustomRules: false,
    addBlockedTopics: [],
    removeBlockedTopics: [],
    addCustomRules: [],
    removeCustomRules: []
  };

  if (
    /\b(reset all|reset settings|reset everything|clear configurations|factory reset)\b/.test(
      lower
    )
  ) {
    result.resetAll = true;
    return result;
  }

  if (/\b(clear blocked topics|unblock all|remove all blocked)\b/.test(lower)) {
    result.clearBlockedTopics = true;
  }
  if (/\b(clear custom rules|clear rules|remove all rules)\b/.test(lower)) {
    result.clearCustomRules = true;
  }

  if (/\b(friendly|warm tone|encouraging|nicer)\b/.test(lower)) result.tone = "friendly";
  else if (/\b(neutral|unbiased tone|objective)\b/.test(lower)) result.tone = "neutral";
  else if (/\b(strict tone|formal)\b/.test(lower)) result.tone = "strict";

  if (/\b(more strict|be strict|stricter|challenge students|higher expectations)\b/.test(lower)) {
    result.strictness = "high";
  } else if (/\b(less strict|more relaxed|easier|gentler)\b/.test(lower)) {
    result.strictness = "low";
  }

  if (/\b(socratic|ask questions first|guide with questions)\b/.test(lower)) {
    result.teachingStyle = "socratic";
  } else if (/\b(step by step|step-by-step|break it down|one step at a time)\b/.test(lower)) {
    result.teachingStyle = "step-by-step";
  } else if (/\b(lecture|direct explanation|explain directly)\b/.test(lower)) {
    result.teachingStyle = "lecture";
  }

  if (/\b(elementary|for kids|younger students|simple words)\b/.test(lower)) {
    result.simplicity = "elementary";
  } else if (/\b(middle school|middle-school)\b/.test(lower)) {
    result.simplicity = "middle-school";
  } else if (/\b(high school|more advanced|advanced level)\b/.test(lower)) {
    result.simplicity = "high-school";
  }

  const unblockMatch = lower.match(
    /(?:unblock|stop blocking|allow|remove topic|enable)\s+([a-z0-9.\s-]+?)(?:$|[,.!?]|(?:\s+(?:please|thank|thanks|but|and)))/i
  );
  if (unblockMatch?.[1]) {
    const cleaned = normalizeTopicLabel(unblockMatch[1]);
    if (cleaned) result.removeBlockedTopics.push(cleaned);
  } else {
    const blockMatch = lower.match(
      /(?:block|ban|disallow|forbid|no)\s+(?:the\s+topic\s+(?:of\s+)?)?([a-z0-9.\s-]+?)(?:$|[,.!?]|(?:\s+(?:please|thank|thanks|but|and)))/i
    );
    if (blockMatch?.[1]) {
      const cleaned = normalizeTopicLabel(blockMatch[1]);
      if (cleaned && !/^(it|that|this|them|all|everything)$/.test(cleaned)) {
        result.addBlockedTopics.push(cleaned);
      }
    }
  }

  return result;
}

function mergeInterpretations(aiParsed = {}, kwParsed = {}) {
  const base = aiParsed && typeof aiParsed === "object" ? aiParsed : {};
  const merged = { ...base };

  if (!merged.tone && kwParsed.tone) merged.tone = kwParsed.tone;
  if (!merged.strictness && kwParsed.strictness) merged.strictness = kwParsed.strictness;
  if (!merged.teachingStyle && kwParsed.teachingStyle) {
    merged.teachingStyle = kwParsed.teachingStyle;
  }
  if (!merged.simplicity && kwParsed.simplicity) merged.simplicity = kwParsed.simplicity;

  if (kwParsed.resetAll) merged.resetAll = true;
  if (kwParsed.clearBlockedTopics) merged.clearBlockedTopics = true;
  if (kwParsed.clearCustomRules) merged.clearCustomRules = true;

  merged.addBlockedTopics = [
    ...(Array.isArray(base.addBlockedTopics) ? base.addBlockedTopics : []),
    ...(Array.isArray(kwParsed.addBlockedTopics) ? kwParsed.addBlockedTopics : [])
  ];
  merged.removeBlockedTopics = [
    ...(Array.isArray(base.removeBlockedTopics) ? base.removeBlockedTopics : []),
    ...(Array.isArray(kwParsed.removeBlockedTopics) ? kwParsed.removeBlockedTopics : [])
  ];
  merged.addCustomRules = [
    ...(Array.isArray(base.addCustomRules) ? base.addCustomRules : []),
    ...(Array.isArray(kwParsed.addCustomRules) ? kwParsed.addCustomRules : [])
  ];
  merged.removeCustomRules = [
    ...(Array.isArray(base.removeCustomRules) ? base.removeCustomRules : []),
    ...(Array.isArray(kwParsed.removeCustomRules) ? kwParsed.removeCustomRules : [])
  ];

  return merged;
}

async function aiInterpret(message = "", currentSettings = {}) {
  try {
    const completion = await ai.chat.completions.create({
      model: INTERPRET_MODEL,
      temperature: 0,
      messages: [
        {
          role: "system",
          content: `You are EDUAI's teacher instruction interpreter.
Understand conversational sentences, greetings, politeness ("hi", "can you", "please", "thank you"), and indirect phrasing to extract exact classroom setting updates.
Convert the teacher's request into ONE valid JSON object. Output ONLY raw JSON (no markdown, no explanation).

Current classroom settings:
${JSON.stringify(currentSettings)}

Allowed JSON keys (ONLY include keys that should change):
{
  "tone": "friendly | neutral | strict",
  "strictness": "low | medium | high",
  "teachingStyle": "step-by-step | socratic | lecture",
  "simplicity": "elementary | middle-school | high-school",
  "addBlockedTopics": ["topic1"],
  "removeBlockedTopics": ["topic1"],
  "addCustomRules": ["rule sentence"],
  "removeCustomRules": ["rule sentence"],
  "clearBlockedTopics": true,
  "clearCustomRules": true,
  "resetAll": true
}

Rules:
- Strip conversational filler like "hi", "can you", "please", or "thank you" from topic names (e.g., "hi can you block politics thank you" -> "addBlockedTopics": ["politics"]).
- Normalize topic names cleanly ("maths" -> "math", "u.s history" / "us history" -> "u.s. history").
- If the message is just a greeting or question with no setting change requested, return {}.`
        },
        { role: "user", content: `Instruction: "${message}"` }
      ]
    });

    let cleanJson = (completion.choices?.[0]?.message?.content || "").trim();
    cleanJson = cleanJson.replace(/^```json/, "").replace(/^```/, "").replace(/```$/, "").trim();

    const firstBrace = cleanJson.indexOf("{");
    const lastBrace = cleanJson.lastIndexOf("}");
    if (firstBrace === -1 || lastBrace === -1) return null;

    const parsed = JSON.parse(cleanJson.slice(firstBrace, lastBrace + 1));
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch (err) {
    console.error("AI Instruction interpretation error:", err);
    return null;
  }
}

function fallbackConversationalReply(changes, finalSettings, wasReset) {
  if (wasReset) {
    return "Done — I've reset everything back to the default settings, with no blocked topics or custom rules.";
  }
  if (changes.length === 0) {
    const blockedText = finalSettings.blockedTopics.length
      ? finalSettings.blockedTopics.join(", ")
      : "none";
    return `Nothing changed there — your class AI is still set to ${finalSettings.tone} tone, ${finalSettings.strictness} strictness, ${finalSettings.teachingStyle} style, and ${finalSettings.simplicity} reading level, with blocked topics set to ${blockedText}.`;
  }
  return `Got it — I've updated the class settings (${changes.join("; ")}). Right now, blocked topics are ${
    finalSettings.blockedTopics.length ? finalSettings.blockedTopics.join(", ") : "none"
  }.`;
}

async function formatConfirmation(
  teacherMessage,
  changes,
  finalSettings,
  wasReset = false,
  classId = null
) {
  const fallback = fallbackConversationalReply(changes, finalSettings, wasReset);
  if (!wasReset && changes.length === 0) {
    return fallback;
  }

  try {
    const completion = await ai.chat.completions.create({
      model: INTERPRET_MODEL,
      temperature: 0.3,
      messages: [
        {
          role: "system",
          content: `You are EDUAI's natural classroom assistant speaking to a teacher in AI Controls.
Reply in 1 to 2 warm, clear, conversational sentences — never use robotic templates, bulleted dumps, or checkmarks like "✓ Classroom Updated".
Only state facts provided below; do not invent changes that did not happen.`
        },
        {
          role: "user",
          content: JSON.stringify({
            classId: classId || "global-hub",
            teacherRequest: teacherMessage,
            wasReset,
            changesApplied: changes,
            currentSettings: finalSettings
          })
        }
      ]
    });

    return (completion.choices?.[0]?.message?.content || "").trim() || fallback;
  } catch (err) {
    console.error("Conversational confirmation error:", err);
    return fallback;
  }
}

async function saveSettings(classId, settings) {
  if (classId) {
    await admin.firestore().collection("classes").doc(classId).set({ settings }, { merge: true });
  } else {
    await admin.firestore().collection("system").doc("globalSettings").set(settings, { merge: true });
  }
}

export async function processTeacherCommand(
  message = "",
  activeSettings = {},
  classId = null
) {
  const currentSettings = {
    tone: activeSettings.tone || defaultSettings.tone,
    strictness: activeSettings.strictness || defaultSettings.strictness,
    teachingStyle: activeSettings.teachingStyle || defaultSettings.teachingStyle,
    simplicity: activeSettings.simplicity || defaultSettings.simplicity,
    blockedTopics: sanitizeList(activeSettings.blockedTopics || []),
    customRules: sanitizeList(activeSettings.customRules || [])
  };

  const aiRaw = await aiInterpret(message, currentSettings);
  const kwRaw = keywordInterpret(message);
  const interpreted = mergeInterpretations(aiRaw, kwRaw);

  if (interpreted.resetAll) {
    const resetSettings = { ...defaultSettings, blockedTopics: [], customRules: [] };
    await saveSettings(classId, resetSettings);
    await logAIActivity({
      userId: "teacher",
      classId: classId || "global-hub",
      role: "teacher",
      subject: "behavior-control",
      safetyTriggered: false
    });
    return {
      settings: resetSettings,
      confirmation: await formatConfirmation(message, [], resetSettings, true, classId)
    };
  }

  const validEnums = validateEnumFields(interpreted);
  const compiledSettings = {
    tone: validEnums.tone ?? currentSettings.tone,
    strictness: validEnums.strictness ?? currentSettings.strictness,
    teachingStyle: validEnums.teachingStyle ?? currentSettings.teachingStyle,
    simplicity: validEnums.simplicity ?? currentSettings.simplicity,
    blockedTopics: sanitizeList([
      ...(interpreted.clearBlockedTopics ? [] : currentSettings.blockedTopics).filter(
        (t) => !sanitizeList(interpreted.removeBlockedTopics || []).includes(t)
      ),
      ...sanitizeList(interpreted.addBlockedTopics || [])
    ]),
    customRules: sanitizeList([
      ...(interpreted.clearCustomRules ? [] : currentSettings.customRules).filter(
        (r) => !sanitizeList(interpreted.removeCustomRules || []).includes(r)
      ),
      ...sanitizeList(interpreted.addCustomRules || [])
    ])
  };

  const changes = [];
  for (const [key, label] of [
    ["tone", "Tone"],
    ["strictness", "Strictness"],
    ["teachingStyle", "Teaching Style"],
    ["simplicity", "Reading Level"]
  ]) {
    if (compiledSettings[key] !== currentSettings[key]) {
      changes.push(`${label}: ${currentSettings[key]} → ${compiledSettings[key]}`);
    }
  }

  if (interpreted.clearBlockedTopics && currentSettings.blockedTopics.length > 0) {
    changes.push("Cleared all blocked topics");
  } else {
    const addedTopics = compiledSettings.blockedTopics.filter(
      (t) => !currentSettings.blockedTopics.includes(t)
    );
    const removedTopics = currentSettings.blockedTopics.filter(
      (t) => !compiledSettings.blockedTopics.includes(t)
    );
    if (addedTopics.length > 0) changes.push(`Blocked Topic(s) added: ${addedTopics.join(", ")}`);
    if (removedTopics.length > 0) {
      changes.push(`Blocked Topic(s) removed: ${removedTopics.join(", ")}`);
    }
  }

  if (interpreted.clearCustomRules && currentSettings.customRules.length > 0) {
    changes.push("Cleared all custom rules");
  } else {
    const addedRules = compiledSettings.customRules.filter(
      (r) => !currentSettings.customRules.includes(r)
    );
    const removedRules = currentSettings.customRules.filter(
      (r) => !currentSettings.customRules.includes(r)
    );
    if (addedRules.length > 0) changes.push(`Custom Rule(s) added: ${addedRules.join("; ")}`);
    if (removedRules.length > 0) {
      changes.push(`Custom Rule(s) removed: ${removedRules.join("; ")}`);
    }
  }

  await saveSettings(classId, compiledSettings);
  await logAIActivity({
    userId: "teacher",
    classId: classId || "global-hub",
    role: "teacher",
    subject: "behavior-control",
    safetyTriggered: false
  });

  return {
    settings: compiledSettings,
    confirmation: await formatConfirmation(
      message,
      changes,
      compiledSettings,
      false,
      classId
    )
  };
}

export default { processTeacherCommand };