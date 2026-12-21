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

const TONE_MAP = {
  friendly: "friendly",
  strict: "strict",
  neutral: "neutral"
};

const STRICTNESS_MAP = {
  low: "low",
  medium: "medium",
  high: "high"
};

const SIMPLICITY_MAP = {
  elementary: "elementary",
  "middle-school": "middle-school",
  "high-school": "high-school"
};

const STYLE_MAP = {
  "step-by-step": "step-by-step",
  socratic: "socratic",
  lecture: "lecture"
};

const TOPIC_ALIASES = {
  maths: "math",
  mathematics: "math",
  "us history": "u.s. history",
  "u.s history": "u.s. history",
  "american history": "u.s. history"
};

function normalizeTopicLabel(raw = "") {
  const cleaned = String(raw).toLowerCase().trim().replace(/\s+/g, " ");
  return TOPIC_ALIASES[cleaned] || cleaned;
}

function validateEnumFields(updates = {}) {
  const valid = {};
  if (updates.tone && TONE_MAP[String(updates.tone).toLowerCase()]) {
    valid.tone = TONE_MAP[String(updates.tone).toLowerCase()];
  }
  if (updates.strictness && STRICTNESS_MAP[String(updates.strictness).toLowerCase()]) {
    valid.strictness = STRICTNESS_MAP[String(updates.strictness).toLowerCase()];
  }
  if (updates.simplicity && SIMPLICITY_MAP[String(updates.simplicity).toLowerCase()]) {
    valid.simplicity = SIMPLICITY_MAP[String(updates.simplicity).toLowerCase()];
  }
  if (updates.teachingStyle && STYLE_MAP[String(updates.teachingStyle).toLowerCase()]) {
    valid.teachingStyle = STYLE_MAP[String(updates.teachingStyle).toLowerCase()];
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
    lower.includes("reset all") ||
    lower.includes("reset settings") ||
    lower.includes("reset everything") ||
    lower.includes("clear configurations") ||
    lower.includes("factory reset")
  ) {
    result.resetAll = true;
    return result;
  }

  if (lower.includes("clear blocked topics") || lower.includes("unblock all")) {
    result.clearBlockedTopics = true;
  }
  if (lower.includes("clear custom rules") || lower.includes("clear rules")) {
    result.clearCustomRules = true;
  }

  if (lower.includes("be friendly") || lower.includes("warm tone") || lower.includes("encouraging")) {
    result.tone = "friendly";
  } else if (lower.includes("be neutral") || lower.includes("unbiased tone")) {
    result.tone = "neutral";
  } else if (lower.includes("strict tone")) {
    result.tone = "strict";
  }

  if (
    lower.includes("be strict") ||
    lower.includes("more strict") ||
    lower.includes("challenge students") ||
    lower.includes("higher expectations")
  ) {
    result.strictness = "high";
  } else if (lower.includes("less strict") || lower.includes("more relaxed")) {
    result.strictness = "low";
  }

  if (lower.includes("socratic") || lower.includes("ask questions")) {
    result.teachingStyle = "socratic";
  } else if (lower.includes("step by step") || lower.includes("step-by-step") || lower.includes("break it down")) {
    result.teachingStyle = "step-by-step";
  } else if (lower.includes("lecture")) {
    result.teachingStyle = "lecture";
  }

  if (lower.includes("elementary") || lower.includes("for kids") || lower.includes("younger students")) {
    result.simplicity = "elementary";
  } else if (lower.includes("middle school") || lower.includes("middle-school")) {
    result.simplicity = "middle-school";
  } else if (lower.includes("high school") || lower.includes("more advanced")) {
    result.simplicity = "high-school";
  }

  const unblockMatch = message.match(
    /(?:unblock|stop blocking|allow|remove topic)\s+([a-zA-Z0-9.\s-]+?)(?:$|,|\.)/i
  );
  if (unblockMatch && unblockMatch[1]) {
    result.removeBlockedTopics.push(normalizeTopicLabel(unblockMatch[1]));
  } else {
    const blockMatch = message.match(
      /(?:block|ban|no)\s+([a-zA-Z0-9.\s-]+?)(?:$|,|\.)/i
    );
    if (blockMatch && blockMatch[1]) {
      result.addBlockedTopics.push(normalizeTopicLabel(blockMatch[1]));
    }
  }

  return result;
}

async function aiInterpret(message = "", currentSettings = {}) {
  try {
    const completion = await ai.chat.completions.create({
      model: INTERPRET_MODEL,
      temperature: 0.1,
      messages: [
        {
          role: "system",
          content: `You are EDUAI's teacher instruction interpreter.
A teacher will describe how they want their classroom AI to behave.
Convert the request into ONE valid JSON object. Output ONLY raw JSON (no markdown, no explanation).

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

Normalize topic names cleanly (e.g. "maths" -> "math", "u.s history" / "us history" -> "u.s. history").
Interpret meaning, not just exact keywords.
Examples:
- "no maths" -> {"addBlockedTopics":["math"]}
- "block U.S history" -> {"addBlockedTopics":["u.s. history"]}
- "Make the AI more challenging but keep it encouraging." -> {"strictness":"high","tone":"friendly"}
- "Don't let students discuss elections or dating." -> {"addBlockedTopics":["elections","dating"]}
- "You can allow politics again." -> {"removeBlockedTopics":["politics"]}
- "Always remind students to show their work." -> {"addCustomRules":["Always remind students to show their work."]}
- "Clear all blocked topics." -> {"clearBlockedTopics":true}
- "Reset everything." -> {"resetAll":true}
`
        },
        { role: "user", content: `Instruction: "${message}"` }
      ]
    });

    let cleanJson = (completion.choices?.[0]?.message?.content || "").trim();
    if (cleanJson.startsWith("```json")) {
      cleanJson = cleanJson.replace(/^```json/, "").replace(/```$/, "").trim();
    } else if (cleanJson.startsWith("```")) {
      cleanJson = cleanJson.replace(/^```/, "").replace(/```$/, "").trim();
    }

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

function formatConfirmation(changes, finalSettings, wasReset = false) {
  if (wasReset) {
    return [
      "✓ Classroom Settings Reset",
      "",
      "All behavior settings, blocked topics, and custom rules have been restored to default.",
      "",
      "Current Behavior:",
      `• Tone: ${finalSettings.tone}`,
      `• Strictness: ${finalSettings.strictness}`,
      `• Teaching Style: ${finalSettings.teachingStyle}`,
      `• Reading Level: ${finalSettings.simplicity}`,
      "• Blocked Topics: None",
      "• Custom Rules: None"
    ].join("\n");
  }

  if (changes.length === 0) {
    return [
      "No classroom settings were changed.",
      "",
      "Current Behavior:",
      `• Tone: ${finalSettings.tone}`,
      `• Strictness: ${finalSettings.strictness}`,
      `• Teaching Style: ${finalSettings.teachingStyle}`,
      `• Reading Level: ${finalSettings.simplicity}`,
      `• Blocked Topics: ${finalSettings.blockedTopics.length ? finalSettings.blockedTopics.join(", ") : "None"}`,
      `• Custom Rules: ${finalSettings.customRules.length ? finalSettings.customRules.join("; ") : "None"}`
    ].join("\n");
  }

  return [
    "✓ Classroom Updated",
    "",
    "Changes applied:",
    ...changes.map((c) => `• ${c}`),
    "",
    "Current Behavior:",
    `• Tone: ${finalSettings.tone}`,
    `• Strictness: ${finalSettings.strictness}`,
    `• Teaching Style: ${finalSettings.teachingStyle}`,
    `• Reading Level: ${finalSettings.simplicity}`,
    `• Blocked Topics: ${finalSettings.blockedTopics.length ? finalSettings.blockedTopics.join(", ") : "None"}`,
    `• Custom Rules: ${finalSettings.customRules.length ? finalSettings.customRules.join("; ") : "None"}`
  ].join("\n");
}

async function saveSettings(classId, settings) {
  if (classId) {
    await admin.firestore().collection("classes").doc(classId).set(
      { settings },
      { merge: true }
    );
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

  // AI interprets first; keyword interpreter is fallback-only
  const aiRaw = await aiInterpret(message, currentSettings);
  const interpreted =
    aiRaw && Object.keys(aiRaw).length > 0 ? aiRaw : keywordInterpret(message);

  // Full Reset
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
      confirmation: formatConfirmation([], resetSettings, true)
    };
  }

  // Validate enum fields
  const validEnums = validateEnumFields(interpreted);
  const finalTone = validEnums.tone ?? currentSettings.tone;
  const finalStrictness = validEnums.strictness ?? currentSettings.strictness;
  const finalStyle = validEnums.teachingStyle ?? currentSettings.teachingStyle;
  const finalSimplicity = validEnums.simplicity ?? currentSettings.simplicity;

  // Update blocked topics
  let nextBlocked = interpreted.clearBlockedTopics
    ? []
    : [...currentSettings.blockedTopics];

  const topicsToRemove = sanitizeList(interpreted.removeBlockedTopics || []);
  if (topicsToRemove.length > 0) {
    nextBlocked = nextBlocked.filter((t) => !topicsToRemove.includes(t));
  }

  const topicsToAdd = sanitizeList(interpreted.addBlockedTopics || []);
  if (topicsToAdd.length > 0) {
    nextBlocked = sanitizeList([...nextBlocked, ...topicsToAdd]);
  }

  // Update custom rules
  let nextRules = interpreted.clearCustomRules
    ? []
    : [...currentSettings.customRules];

  const rulesToRemove = sanitizeList(interpreted.removeCustomRules || []);
  if (rulesToRemove.length > 0) {
    nextRules = nextRules.filter((r) => !rulesToRemove.includes(r));
  }

  const rulesToAdd = sanitizeList(interpreted.addCustomRules || []);
  if (rulesToAdd.length > 0) {
    nextRules = sanitizeList([...nextRules, ...rulesToAdd]);
  }

  const compiledSettings = {
    tone: finalTone,
    strictness: finalStrictness,
    teachingStyle: finalStyle,
    simplicity: finalSimplicity,
    blockedTopics: nextBlocked,
    customRules: nextRules
  };

  // Diff for structured confirmation
  const changes = [];
  if (finalTone !== currentSettings.tone) {
    changes.push(`Tone: ${currentSettings.tone} → ${finalTone}`);
  }
  if (finalStrictness !== currentSettings.strictness) {
    changes.push(`Strictness: ${currentSettings.strictness} → ${finalStrictness}`);
  }
  if (finalStyle !== currentSettings.teachingStyle) {
    changes.push(`Teaching Style: ${currentSettings.teachingStyle} → ${finalStyle}`);
  }
  if (finalSimplicity !== currentSettings.simplicity) {
    changes.push(`Reading Level: ${currentSettings.simplicity} → ${finalSimplicity}`);
  }

  if (interpreted.clearBlockedTopics && currentSettings.blockedTopics.length > 0) {
    changes.push("Cleared all blocked topics");
  } else {
    const addedTopics = nextBlocked.filter((t) => !currentSettings.blockedTopics.includes(t));
    const removedTopics = currentSettings.blockedTopics.filter((t) => !nextBlocked.includes(t));
    if (addedTopics.length > 0) changes.push(`Blocked Topic(s) added: ${addedTopics.join(", ")}`);
    if (removedTopics.length > 0) changes.push(`Blocked Topic(s) removed: ${removedTopics.join(", ")}`);
  }

  if (interpreted.clearCustomRules && currentSettings.customRules.length > 0) {
    changes.push("Cleared all custom rules");
  } else {
    const addedRules = nextRules.filter((r) => !currentSettings.customRules.includes(r));
    const removedRules = currentSettings.customRules.filter((r) => !nextRules.includes(r));
    if (addedRules.length > 0) changes.push(`Custom Rule(s) added: ${addedRules.join("; ")}`);
    if (removedRules.length > 0) changes.push(`Custom Rule(s) removed: ${removedRules.join("; ")}`);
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
    confirmation: formatConfirmation(changes, compiledSettings, false)
  };
}

export default {
  processTeacherCommand
};