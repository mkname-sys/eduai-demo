// src/utils/safety/safetyChecks.js

const cheatingPatterns = [
  /\bgive\s+me\s+(the\s+)?(answer|soln|resp)/i,
  /\b(test|exam|quiz|homework|assessment)\s+(answer|key|solution|cheat)/i,
  /\bdo\s+my\s+(test|exam|quiz|homework|classwork)/i,
  /\bcheat\s+for\s+me\s*/i,
  /\bsolve\s+this\s+(test|exam|quiz)/i
];

const TOPIC_SYNONYMS = {
  math: [
    /\b(math|maths|mathematics|algebra|geometry|calculus|trigonometry|arithmetic|fraction|equation|formula|slope|polynomial|derivative|integral|addition|subtraction|multiplication|division)\b/i,
    /\d+\s*[\+\-\*\/×÷=^]\s*\d+/ // catches "1+1", "2 * 3", "10/2", etc.
  ],
  science: [
    /\b(science|biology|chemistry|physics|photosynthesis|mitosis|meiosis|cell|atom|molecule|gravity|evolution|ecosystem)\b/i
  ],
  "u.s. history": [
    /\b(u\.?s\.?\s*history|american\s+history|alexander\s+hamilton|george\s+washington|abraham\s+lincoln|civil\s+war|founding\s+fathers|donald\s+trump|declaration\s+of\s+independence)\b/i
  ],
  politics: [
    /\b(politics|political|election|president|senate|congress|democrat|republican|government|vote|voting|trump|biden)\b/i
  ]
};

function escapeRegex(str = "") {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function normalizeTopic(raw = "") {
  const t = String(raw || "").toLowerCase().trim().replace(/\s+/g, " ");
  if (t === "maths" || t === "mathematics") return "math";
  if (t === "us history" || t === "u.s history" || t === "american history") {
    return "u.s. history";
  }
  return t;
}

function matchesTopicPhrase(questionLower, topicRaw) {
  const topic = normalizeTopic(topicRaw);
  if (!topic) return false;

  // Exact match
  if (/\s/.test(topic) || /[^a-z0-9]/.test(topic)) {
    if (questionLower.includes(topic)) return true;
  } else {
    const boundaryRegex = new RegExp(`\\b${escapeRegex(topic)}\\b`, "i");
    if (boundaryRegex.test(questionLower)) return true;
  }

  // Parent-subject & subtopic pattern match (catches "1+1", "slope", etc.)
  const patterns = TOPIC_SYNONYMS[topic];
  if (patterns && patterns.some((rx) => rx.test(questionLower))) {
    return true;
  }

  return false;
}

export function runSafetyChecks(question, teacherBlockedTopics = []) {
  if (!question || typeof question !== "string") {
    return { allowed: false, message: "Invalid message frame configuration." };
  }

  const q = question.trim().toLowerCase();

  // 1. Dynamic teacher-blocked topics from Firestore
  if (Array.isArray(teacherBlockedTopics)) {
    for (const topic of teacherBlockedTopics) {
      if (matchesTopicPhrase(q, topic)) {
        return {
          allowed: false,
          message:
            "I am unable to assist with that specific topic under current classroom settings. Let's try focusing on a different concept!"
        };
      }
    }
  }

  // 2. Core academic cheating protections
  const triggersCheating = cheatingPatterns.some((pattern) => pattern.test(q));
  if (triggersCheating) {
    return {
      allowed: false,
      message:
        "I can absolutely help you understand how this concept works step-by-step, but I cannot provide direct exam keys or test answers. Let's practice solving a similar example together!"
    };
  }

  return { allowed: true, message: null };
}

export default { runSafetyChecks };